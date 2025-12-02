const express = require('express');
const session = require('express-session');
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcrypt');
const path = require('path');
const Groq = require('groq-sdk');
const multer = require('multer');
const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');

// Setup multer for temporary file storage
const tempDir = path.join(__dirname, 'temp');
if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, tempDir),
  filename: (req, file, cb) => cb(null, `${req.session.user_id}_${Date.now()}${path.extname(file.originalname)}`)
});

const upload = multer({ 
  storage,
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime', 'application/octet-stream'];
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedExt = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.mp4', '.webm', '.mov', '.avi', '.mkv'];
    
    // Accept if MIME type is in allowed list OR if extension is video/image
    const mimeOk = allowed.includes(file.mimetype);
    const extOk = allowedExt.includes(ext);
    
    if (mimeOk || extOk) {
      cb(null, true);
    } else {
      cb(new Error('Only images/videos allowed'), false);
    }
  },
  limits: { fileSize: 150 * 1024 * 1024 } // 150MB
});

// Upload to Catbox.moe (FREE, permanent, works everywhere)
async function uploadToCatbox(filePath) {
  try {
    const form = new FormData();
    form.append('fileToUpload', fs.createReadStream(filePath));
    form.append('reqtype', 'fileupload');
    
    console.log('📤 Uploading to Catbox.moe:', filePath);
    
    const response = await axios.post('https://catbox.moe/user/api.php', form, {
      headers: form.getHeaders(),
      timeout: 30000,
      maxRedirects: 5
    });
    
    // Catbox returns the URL directly as text
    const url = response.data?.trim();
    console.log('📥 Catbox response:', url);
    
    if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
      console.log('✅ Upload successful:', url);
      return url;
    }
    
    console.error('❌ Invalid URL response from Catbox:', response.data);
    throw new Error('Invalid response from Catbox');
  } catch (err) {
    console.error('❌ Catbox upload error:', err.message);
    console.error('📍 Error details:', err.response?.status, err.response?.data);
    return null;
  }
}

const app = express();
const PORT = 5000;

const MONGO_URI = 'mongodb+srv://ajifu917:ajifu917@atlascluster.sws1np9.mongodb.net/myDatabase?retryWrites=true&w=majority';
let db;
let client;
let groq = null;

let auraBotId = null;

// Rate limiting: max 20 messages per minute per user
const userMessageCounts = new Map();
const RATE_LIMIT_MESSAGES = 20;
const RATE_LIMIT_WINDOW = 60000; // 1 minute in ms

function checkRateLimit(userId) {
  const now = Date.now();
  const userKey = userId.toString();
  
  if (!userMessageCounts.has(userKey)) {
    userMessageCounts.set(userKey, []);
  }
  
  const timestamps = userMessageCounts.get(userKey);
  const recentMessages = timestamps.filter(t => now - t < RATE_LIMIT_WINDOW);
  
  if (recentMessages.length >= RATE_LIMIT_MESSAGES) {
    return false; // Rate limited
  }
  
  recentMessages.push(now);
  userMessageCounts.set(userKey, recentMessages);
  
  // Cleanup old entries periodically
  if (Math.random() < 0.1) {
    for (const [key, msgs] of userMessageCounts.entries()) {
      const valid = msgs.filter(t => now - t < RATE_LIMIT_WINDOW);
      if (valid.length === 0) userMessageCounts.delete(key);
      else userMessageCounts.set(key, valid);
    }
  }
  
  return true;
}

async function connectMongo() {
  try {
    client = new MongoClient(MONGO_URI, { useUnifiedTopology: true });
    await client.connect();
    db = client.db('socialapp');
    console.log('✓ Connected to MongoDB');
    
    await db.collection('users').createIndex({ username: 1 }, { unique: true }).catch(() => {});
    await db.collection('users').createIndex({ email: 1 }, { unique: true }).catch(() => {});
    await db.collection('posts').createIndex({ user_id: 1 }).catch(() => {});
    await db.collection('likes').createIndex({ user_id: 1, post_id: 1 }, { unique: true }).catch(() => {});
    await db.collection('comments').createIndex({ post_id: 1 }).catch(() => {});
    await db.collection('follows').createIndex({ follower_id: 1, following_id: 1 }, { unique: true }).catch(() => {});
    // Don't use unique index on array field - use application-level uniqueness instead
    await db.collection('conversations').createIndex({ participants: 1 }).catch(() => {});
    await db.collection('messages').createIndex({ conversation_id: 1, created_at: -1 }).catch(() => {});
    await db.collection('notifications').createIndex({ user_id: 1, created_at: -1 }).catch(() => {});
    
    // Create or get Aura Bot user
    let auraBot = await db.collection('users').findOne({ username: 'AuraBot' });
    if (!auraBot) {
      const result = await db.collection('users').insertOne({
        username: 'AuraBot',
        email: 'bot@aura.local',
        password: await bcrypt.hash('aurabot123', 10),
        bio: '🤖 AI Assistant for Aura | Chatting & Questions About Aura',
        created_at: new Date()
      });
      auraBotId = result.insertedId.toString();
      console.log('✓ AuraBot created:', auraBotId);
    } else {
      auraBotId = auraBot._id.toString();
      console.log('✓ AuraBot found:', auraBotId);
    }
  } catch (err) {
    console.log('MongoDB error:', err.message);
  }
}

async function generateAIResponse(userMessage, username) {
  try {
    if (!groq) return null;
    
    const prompt = `You are AuraBot, an AI assistant for the Aura social media application created by AJI ART.
Your version/identity: "Aura AI by AJI ART"
Aura is a lightweight social media platform with cyberpunk theme featuring:
- Posts, likes, comments, and following system
- Real-time chat messaging with conversations
- Notifications for likes, comments, and messages
- Friend suggestions
- Multi-language support (Indonesian & English)
- AI-powered features (AI Suggest for posts, AI Reply)
- Cyberpunk UI with neon colors and glowing effects

User "${username}" said: "${userMessage}"

If they ask about your version, identity, or who created you, answer: "I'm Aura AI by AJI ART! 🤖 Your AI assistant for the Aura social media platform."
Otherwise respond helpfully about Aura or answer their question. Keep responses short and friendly (1-2 sentences max). Use emojis occasionally. If not about Aura, still be helpful but guide them back to Aura features.`;

    const message = await groq.chat.completions.create({
      messages: [{ role: 'user', content: prompt }],
      model: 'llama-3.3-70b-versatile',
      max_tokens: 150
    });
    
    return message.choices[0]?.message?.content || null;
  } catch (err) {
    return null;
  }
}

try {
  const apiKey = process.env.GROQ_API_KEY;
  if (apiKey) {
    groq = new Groq({ apiKey });
    console.log('✓ Groq AI initialized');
  } else {
    console.log('⚠ GROQ_API_KEY not set - AI features disabled');
  }
} catch (err) {
  console.log('⚠ Groq error:', err.message);
}

app.use(express.static('public'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(session({
  secret: 'your-secret-key-12345',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 24 }
}));

app.get('/', (req, res) => {
  if (!req.session.user_id) return res.redirect('/login');
  res.render('dashboard', { session: req.session });
});

app.get('/login', (req, res) => {
  res.render('login', { error: null });
});

app.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await db.collection('users').findOne({ username });
    
    if (user && await bcrypt.compare(password, user.password)) {
      req.session.user_id = user._id.toString();
      req.session.username = user.username;
      return res.redirect('/');
    }
    
    res.render('login', { error: 'Invalid credentials' });
  } catch (err) {
    res.render('login', { error: 'Login error' });
  }
});

app.get('/register', (req, res) => {
  res.render('register', { error: null });
});

app.post('/register', async (req, res) => {
  try {
    const { username, email, password } = req.body;
    
    if (!username || !email || !password) {
      return res.render('register', { error: 'All fields required' });
    }
    
    const existingUser = await db.collection('users').findOne({ 
      $or: [{ username }, { email }] 
    });
    
    if (existingUser) {
      return res.render('register', { error: 'Username/Email already exists' });
    }
    
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await db.collection('users').insertOne({
      username,
      email,
      password: hashedPassword,
      bio: '',
      created_at: new Date()
    });
    
    req.session.user_id = result.insertedId.toString();
    req.session.username = username;
    res.redirect('/');
  } catch (err) {
    res.render('register', { error: 'Registration failed' });
  }
});

app.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/login');
});

app.get('/profile/:username', async (req, res) => {
  try {
    if (!req.session.user_id) return res.redirect('/login');
    
    const user = await db.collection('users').findOne({ username: req.params.username });
    if (!user) return res.status(404).send('User not found');
    
    const followers = await db.collection('follows').countDocuments({ following_id: user._id });
    const following = await db.collection('follows').countDocuments({ follower_id: user._id });
    const isFollowing = await db.collection('follows').findOne({ 
      follower_id: new ObjectId(req.session.user_id), 
      following_id: user._id 
    });
    const isOwnProfile = req.session.user_id === user._id.toString();
    
    res.render('profile', {
      profile_user: {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        bio: user.bio,
        profile_picture: user.profile_picture,
        created_at: user.created_at,
        followers,
        following,
        isFollowing: isFollowing ? true : false,
        isOwnProfile
      }
    });
  } catch (err) {
    res.status(500).send('Error');
  }
});

app.post('/api/profile/edit', upload.single('profile_picture'), async (req, res) => {
  try {
    if (!req.session.user_id) return res.status(401).json({ error: 'Not logged in' });
    
    const { username, bio } = req.body;
    const updateData = {};
    
    if (username) updateData.username = username;
    if (bio !== undefined) updateData.bio = bio;
    
    // Upload profile picture to Catbox if provided
    if (req.file) {
      const catboxUrl = await uploadToCatbox(req.file.path);
      if (catboxUrl) {
        updateData.profile_picture = catboxUrl;
        // Delete temporary file after upload
        fs.unlink(req.file.path, (err) => {
          if (err) console.error('Failed to delete temp file:', err);
        });
      } else {
        // Delete temp file on upload failure
        fs.unlink(req.file.path, (err) => {
          if (err) console.error('Failed to delete temp file:', err);
        });
        return res.status(500).json({ error: 'Failed to upload image to Catbox' });
      }
    }
    
    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({ error: 'No data to update' });
    }
    
    await db.collection('users').updateOne(
      { _id: new ObjectId(req.session.user_id) },
      { $set: updateData }
    );
    
    res.json({ success: true, profile_picture: updateData.profile_picture });
  } catch (err) {
    console.error('Profile edit error:', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

app.get('/api/posts', async (req, res) => {
  try {
    if (!req.session.user_id) return res.json([]);
    
    const posts = await db.collection('posts')
      .find({})
      .sort({ created_at: -1 })
      .limit(50)
      .toArray();
    
    const postsWithData = await Promise.all(posts.map(async (post) => {
      const user = await db.collection('users').findOne({ _id: post.user_id });
      const likesCount = await db.collection('likes').countDocuments({ post_id: post._id });
      const liked = await db.collection('likes').findOne({ 
        user_id: new ObjectId(req.session.user_id), 
        post_id: post._id 
      });
      
      return {
        id: post._id.toString(),
        user_id: post.user_id.toString(),
        username: user?.username || 'Unknown',
        content: post.content,
        media_url: post.media_url || null,
        media_type: post.media_type || null,
        created_at: post.created_at,
        likes_count: likesCount,
        liked: liked ? 1 : 0,
        is_own: post.user_id.toString() === req.session.user_id
      };
    }));
    
    res.json(postsWithData);
  } catch (err) {
    res.json([]);
  }
});

app.post('/api/post', upload.single('media'), async (req, res) => {
  try {
    console.log('📝 [POST] Request received');
    if (!req.session.user_id) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(401).json({ error: 'Not logged in' });
    }
    
    const { content } = req.body;
    if (!content && !req.file) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'Content or media required' });
    }
    
    const postData = {
      user_id: new ObjectId(req.session.user_id),
      content: content || '',
      created_at: new Date()
    };
    
    // Upload media if provided
    if (req.file) {
      const mediaUrl = await uploadToCatbox(req.file.path);
      if (mediaUrl) {
        postData.media_url = mediaUrl;
        // Detect media_type from file extension (not MIME type which can be wrong)
        const ext = path.extname(req.file.originalname).toLowerCase();
        const videoExt = ['.mp4', '.webm', '.mov', '.avi', '.mkv', '.flv', '.m4v'];
        postData.media_type = videoExt.includes(ext) ? 'video' : 'image';
        fs.unlink(req.file.path, () => {});
      } else {
        fs.unlink(req.file.path, () => {});
        return res.status(500).json({ error: 'Media upload failed' });
      }
    }
    
    const result = await db.collection('posts').insertOne(postData);
    console.log('✅ [POST] Post created:', result.insertedId);
    res.json({ success: true });
  } catch (err) {
    if (req.file) fs.unlink(req.file.path, () => {});
    console.error('❌ [POST] Error:', err.message);
    res.status(500).json({ error: 'Post creation failed' });
  }
});

app.delete('/api/post/:post_id', async (req, res) => {
  try {
    if (!req.session.user_id) return res.status(401).json({ error: 'Not logged in' });
    
    const post = await db.collection('posts').findOne({ _id: new ObjectId(req.params.post_id) });
    if (!post || post.user_id.toString() !== req.session.user_id) {
      return res.status(403).json({ error: 'Cannot delete' });
    }
    
    await db.collection('posts').deleteOne({ _id: new ObjectId(req.params.post_id) });
    await db.collection('likes').deleteMany({ post_id: new ObjectId(req.params.post_id) });
    await db.collection('comments').deleteMany({ post_id: new ObjectId(req.params.post_id) });
    
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed' });
  }
});

app.post('/api/follow/:user_id', async (req, res) => {
  try {
    if (!req.session.user_id) return res.status(401).json({ error: 'Not logged in' });
    
    const targetId = new ObjectId(req.params.user_id);
    const followerId = new ObjectId(req.session.user_id);
    
    if (targetId.toString() === followerId.toString()) {
      return res.json({ following: false });
    }
    
    const isFollowing = await db.collection('follows').findOne({ 
      follower_id: followerId, 
      following_id: targetId 
    });
    
    if (isFollowing) {
      await db.collection('follows').deleteOne({ follower_id: followerId, following_id: targetId });
    } else {
      await db.collection('follows').insertOne({ follower_id: followerId, following_id: targetId });
    }
    
    res.json({ following: !isFollowing });
  } catch (err) {
    res.status(500).json({ error: 'Failed' });
  }
});

app.get('/api/search', async (req, res) => {
  try {
    if (!req.session.user_id) return res.json([]);
    
    const { q } = req.query;
    if (!q || q.length < 2) return res.json([]);
    
    const users = await db.collection('users')
      .find({ username: { $regex: q, $options: 'i' } })
      .limit(10)
      .toArray();
    
    const usersWithStats = await Promise.all(users.map(async (user) => {
      const following = await db.collection('follows').findOne({ 
        follower_id: new ObjectId(req.session.user_id), 
        following_id: user._id 
      });
      
      return {
        id: user._id.toString(),
        username: user.username,
        following: following ? true : false
      };
    }));
    
    res.json(usersWithStats);
  } catch (err) {
    res.json([]);
  }
});

app.post('/api/ai/suggest', async (req, res) => {
  try {
    console.log('🤖 [AI Suggest] Request received');
    console.log('📄 [AI Suggest] Content:', req.body.content);
    console.log('🔧 [AI Suggest] Groq status:', groq ? 'initialized' : 'NOT initialized');
    
    const { content } = req.body;
    if (!content) {
      console.log('❌ [AI Suggest] No content');
      return res.status(400).json({ error: 'No content', suggestion: content });
    }
    
    if (!groq) {
      console.log('⚠️ [AI Suggest] Groq not available, API key missing');
      return res.json({ suggestion: content + ' (AI not available)' });
    }
    
    console.log('📤 [AI Suggest] Calling Groq API with Kimi model...');
    const chatCompletion = await groq.chat.completions.create({
      messages: [
        { role: 'user', content: `Improve this social media post briefly. Max 100 chars. Reply with only the improved text. Original: "${content}"` }
      ],
      model: 'moonshotai/kimi-k2-instruct-0905',
      temperature: 0.6,
      max_completion_tokens: 200,
      top_p: 1,
      stream: false
    });
    
    const suggestion = chatCompletion.choices[0].message.content;
    console.log('✅ [AI Suggest] Success:', suggestion);
    res.json({ suggestion });
  } catch (err) {
    console.error('❌ [AI Suggest] Error:', err.message);
    console.error('📋 [AI Suggest] Stack:', err.stack);
    res.status(500).json({ error: err.message, suggestion: req.body.content });
  }
});

app.post('/api/ai/reply', async (req, res) => {
  try {
    console.log('🤖 [AI Reply] Request received');
    const { post_id } = req.body;
    
    if (!groq) {
      console.log('⚠️ [AI Reply] Groq not available');
      return res.json({ reply: '😊 Great post!' });
    }
    
    const post = await db.collection('posts').findOne({ _id: new ObjectId(post_id) });
    console.log('📝 [AI Reply] Post content:', post?.content);
    
    const chatCompletion = await groq.chat.completions.create({
      messages: [
        { role: 'user', content: `Reply briefly to this post (max 50 chars): "${post?.content || 'Nice post!'}"` }
      ],
      model: 'moonshotai/kimi-k2-instruct-0905',
      temperature: 0.6,
      max_completion_tokens: 100,
      top_p: 1,
      stream: false
    });
    
    const reply = chatCompletion.choices[0].message.content;
    console.log('✅ [AI Reply] Success:', reply);
    res.json({ reply });
  } catch (err) {
    console.error('❌ [AI Reply] Error:', err.message);
    res.json({ reply: '😊 Great post!' });
  }
});

app.post('/api/like/:post_id', async (req, res) => {
  try {
    if (!req.session.user_id) {
      console.log('❤️ [LIKE] No user_id in session');
      return res.status(401).json({ error: 'Not logged in' });
    }
    
    const postId = new ObjectId(req.params.post_id);
    const userId = new ObjectId(req.session.user_id);
    
    console.log('❤️ [LIKE] User:', userId, 'Post:', postId);
    
    const liked = await db.collection('likes').findOne({ user_id: userId, post_id: postId });
    console.log('❤️ [LIKE] Already liked?', !!liked);
    
    if (liked) {
      await db.collection('likes').deleteOne({ user_id: userId, post_id: postId });
    } else {
      await db.collection('likes').insertOne({ user_id: userId, post_id: postId });
      
      // Buat notifikasi
      const post = await db.collection('posts').findOne({ _id: postId });
      const liker = await db.collection('users').findOne({ _id: userId });
      if (post && liker && post.user_id.toString() !== userId.toString()) {
        await db.collection('notifications').insertOne({
          user_id: post.user_id,
          type: 'like',
          actor_id: userId,
          actor_username: liker.username,
          post_id: postId,
          post_content: post.content,
          created_at: new Date(),
          read: false
        });
      }
    }
    
    const likes = await db.collection('likes').countDocuments({ post_id: postId });
    console.log('❤️ [LIKE] Total likes:', likes, 'Now liked:', !liked);
    res.json({ likes, liked: !liked });
  } catch (err) {
    console.error('❌ [LIKE] Error:', err.message);
    res.status(500).json({ error: 'Failed' });
  }
});

app.post('/api/comment/:post_id', async (req, res) => {
  try {
    if (!req.session.user_id) return res.status(401).json({ error: 'Not logged in' });
    
    const { content } = req.body;
    if (!content) return res.status(400).json({ error: 'Content required' });
    
    const userId = new ObjectId(req.session.user_id);
    const postId = new ObjectId(req.params.post_id);
    
    const result = await db.collection('comments').insertOne({
      user_id: userId,
      post_id: postId,
      content,
      created_at: new Date()
    });
    
    const comment = await db.collection('comments').findOne({ _id: result.insertedId });
    const user = await db.collection('users').findOne({ _id: comment.user_id });
    
    // Buat notifikasi
    const post = await db.collection('posts').findOne({ _id: postId });
    if (post && post.user_id.toString() !== userId.toString()) {
      await db.collection('notifications').insertOne({
        user_id: post.user_id,
        type: 'comment',
        actor_id: userId,
        actor_username: user?.username,
        post_id: postId,
        post_content: post.content,
        comment_content: content,
        created_at: new Date(),
        read: false
      });
    }
    
    res.json({
      id: comment._id.toString(),
      username: user?.username,
      content: comment.content,
      created_at: comment.created_at
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed' });
  }
});

app.get('/api/comments/:post_id', async (req, res) => {
  try {
    const comments = await db.collection('comments')
      .find({ post_id: new ObjectId(req.params.post_id) })
      .sort({ created_at: -1 })
      .toArray();
    
    const commentsWithUser = await Promise.all(comments.map(async (comment) => {
      const user = await db.collection('users').findOne({ _id: comment.user_id });
      return {
        id: comment._id.toString(),
        username: user?.username || 'Unknown',
        content: comment.content,
        created_at: comment.created_at
      };
    }));
    
    res.json(commentsWithUser);
  } catch (err) {
    res.json([]);
  }
});

app.get('/api/user-posts/:username', async (req, res) => {
  try {
    const user = await db.collection('users').findOne({ username: req.params.username });
    if (!user) return res.json([]);
    
    const posts = await db.collection('posts')
      .find({ user_id: user._id })
      .sort({ created_at: -1 })
      .limit(50)
      .toArray();
    
    const postsWithData = await Promise.all(posts.map(async (post) => {
      const likesCount = await db.collection('likes').countDocuments({ post_id: post._id });
      const liked = req.session.user_id ? await db.collection('likes').findOne({ 
        user_id: new ObjectId(req.session.user_id), 
        post_id: post._id 
      }) : null;
      
      return {
        id: post._id.toString(),
        username: user.username,
        content: post.content,
        created_at: post.created_at,
        likes_count: likesCount,
        liked: liked ? 1 : 0,
        is_own: req.session.user_id === user._id.toString()
      };
    }));
    
    res.json(postsWithData);
  } catch (err) {
    res.json([]);
  }
});

// CHAT ENDPOINTS
app.get('/suggestions', (req, res) => {
  if (!req.session.user_id) return res.redirect('/login');
  res.render('suggestions', { session: req.session });
});

app.get('/chat', (req, res) => {
  if (!req.session.user_id) return res.redirect('/login');
  res.render('chat', { session: req.session });
});

app.get('/chat/:user_id', async (req, res) => {
  try {
    if (!req.session.user_id) return res.redirect('/login');
    const otherUserId = req.params.user_id;
    const otherUser = await db.collection('users').findOne({ _id: new ObjectId(otherUserId) });
    if (!otherUser) return res.status(404).send('User not found');
    res.render('chat', { session: req.session, other_user_id: otherUserId, other_username: otherUser.username });
  } catch (err) {
    res.redirect('/chat');
  }
});

app.post('/api/message/send', async (req, res) => {
  try {
    if (!req.session.user_id) return res.status(401).json({ error: 'Not logged in' });
    
    // Check rate limit (20 messages per minute)
    if (!checkRateLimit(req.session.user_id)) {
      return res.status(429).json({ error: 'Rate limited: max 20 messages per minute' });
    }
    
    const { recipient_id, content } = req.body;
    if (!content) return res.status(400).json({ error: 'Content required' });
    
    const userId = new ObjectId(req.session.user_id);
    const recipientId = new ObjectId(recipient_id);
    const participants = [userId, recipientId].sort((a, b) => a.toString().localeCompare(b.toString()));
    
    // Find or create conversation
    let conv = await db.collection('conversations').findOne({ 
      participants: { $all: [userId, recipientId] } 
    });
    
    if (!conv) {
      const result = await db.collection('conversations').insertOne({
        participants,
        created_at: new Date(),
        last_message: content,
        last_message_at: new Date()
      });
      conv = { _id: result.insertedId };
    }
    
    // Always update last message for existing or newly created
    if (conv && conv._id) {
      await db.collection('conversations').updateOne(
        { _id: conv._id },
        { $set: { last_message: content, last_message_at: new Date() } }
      );
    }
    
    const msg = await db.collection('messages').insertOne({
      conversation_id: conv._id,
      sender_id: userId,
      recipient_id: recipientId,
      content,
      created_at: new Date(),
      read: false
    });
    
    const sender = await db.collection('users').findOne({ _id: userId });
    
    // Buat notifikasi chat
    await db.collection('notifications').insertOne({
      user_id: recipientId,
      type: 'message',
      actor_id: userId,
      actor_username: sender.username,
      message_content: content,
      created_at: new Date(),
      read: false
    });
    
    // AI Bot auto-response if message mentions "aura" or is to AuraBot
    if (auraBotId && (recipientId.toString() === auraBotId || /aura|help|how|what|feature/i.test(content))) {
      setTimeout(async () => {
        try {
          const aiResponse = await generateAIResponse(content, sender.username);
          if (aiResponse) {
            const auraUserObj = new ObjectId(auraBotId);
            await db.collection('messages').insertOne({
              conversation_id: conv._id,
              sender_id: auraUserObj,
              recipient_id: userId,
              content: aiResponse,
              created_at: new Date(Date.now() + 1000),
              read: false
            });
            
            await db.collection('conversations').updateOne(
              { _id: conv._id },
              { $set: { last_message: aiResponse, last_message_at: new Date(Date.now() + 1000) } }
            );
            
            await db.collection('notifications').insertOne({
              user_id: userId,
              type: 'message',
              actor_id: auraUserObj,
              actor_username: 'AuraBot',
              message_content: aiResponse,
              created_at: new Date(Date.now() + 1000),
              read: false
            });
          }
        } catch (err) {
          console.error('AI response error:', err);
        }
      }, 1500);
    }
    
    res.json({
      id: msg.insertedId.toString(),
      sender_id: userId.toString(),
      sender_username: sender.username,
      content,
      created_at: new Date(),
      read: false
    });
  } catch (err) {
    console.error('Send message error:', {
      message: err.message,
      code: err.code,
      stack: err.stack
    });
    res.status(500).json({ error: 'Failed to send message: ' + err.message });
  }
});

app.get('/api/messages/:user_id', async (req, res) => {
  try {
    if (!req.session.user_id) return res.status(401).json({ error: 'Not logged in' });
    
    const userId = new ObjectId(req.session.user_id);
    const otherUserId = new ObjectId(req.params.user_id);
    
    const messages = await db.collection('messages')
      .find({
        $or: [
          { sender_id: userId, recipient_id: otherUserId },
          { sender_id: otherUserId, recipient_id: userId }
        ]
      })
      .sort({ created_at: 1 })
      .limit(100)
      .toArray();
    
    const msgData = messages.map(m => ({
      id: m._id.toString(),
      sender_id: m.sender_id.toString(),
      content: m.content,
      created_at: m.created_at,
      read: m.read
    }));
    
    res.json(msgData);
  } catch (err) {
    res.status(500).json([]);
  }
});

app.get('/api/me', async (req, res) => {
  if (!req.session.user_id) return res.status(401).json({ error: 'Not logged in' });
  res.json({ user_id: req.session.user_id });
});

app.get('/api/conversations', async (req, res) => {
  try {
    if (!req.session.user_id) return res.status(401).json({ error: 'Not logged in' });
    
    const userId = new ObjectId(req.session.user_id);
    const conversations = await db.collection('conversations')
      .find({ participants: userId })
      .sort({ last_message_at: -1 })
      .toArray();
    
    const convData = await Promise.all(conversations.map(async (conv) => {
      const otherId = conv.participants.find(p => p.toString() !== userId.toString());
      const otherUser = await db.collection('users').findOne({ _id: otherId });
      return {
        conversation_id: conv._id.toString(),
        other_user_id: otherId.toString(),
        other_user_username: otherUser?.username,
        last_message: conv.last_message,
        last_message_at: conv.last_message_at
      };
    }));
    
    res.json(convData);
  } catch (err) {
    res.status(500).json([]);
  }
});

// NOTIFICATION ENDPOINTS
app.get('/api/notifications', async (req, res) => {
  try {
    if (!req.session.user_id) return res.status(401).json({ error: 'Not logged in' });
    
    const userId = new ObjectId(req.session.user_id);
    const notifs = await db.collection('notifications')
      .find({ user_id: userId })
      .sort({ created_at: -1 })
      .limit(50)
      .toArray();
    
    const notifData = notifs.map(n => ({
      id: n._id.toString(),
      type: n.type,
      actor_username: n.actor_username,
      actor_id: n.actor_id?.toString(),
      message: n.type === 'like' ? `❤️ ${n.actor_username} liked your post` : 
               n.type === 'comment' ? `💬 ${n.actor_username} commented` :
               n.type === 'message' ? `📨 ${n.actor_username} sent you a message` : 'notification',
      post_content: n.post_content,
      created_at: n.created_at,
      read: n.read
    }));
    
    res.json(notifData);
  } catch (err) {
    res.status(500).json([]);
  }
});

app.get('/api/unread-count', async (req, res) => {
  try {
    if (!req.session.user_id) return res.status(401).json({ error: 'Not logged in' });
    
    const userId = new ObjectId(req.session.user_id);
    
    // Auto-delete notifications older than 1 week
    const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    await db.collection('notifications').deleteMany({ 
      user_id: userId, 
      created_at: { $lt: oneWeekAgo } 
    });
    
    const count = await db.collection('notifications').countDocuments({ user_id: userId, read: false });
    res.json({ unread_count: count });
  } catch (err) {
    res.status(500).json({ unread_count: 0 });
  }
});

app.post('/api/notifications/mark-all-read', async (req, res) => {
  try {
    if (!req.session.user_id) return res.status(401).json({ error: 'Not logged in' });
    
    const userId = new ObjectId(req.session.user_id);
    await db.collection('notifications').updateMany(
      { user_id: userId, read: false },
      { $set: { read: true } }
    );
    
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to mark as read' });
  }
});

// FRIEND SUGGESTIONS
app.get('/api/suggestions', async (req, res) => {
  try {
    if (!req.session.user_id) return res.status(401).json({ error: 'Not logged in' });
    
    const userId = new ObjectId(req.session.user_id);
    
    // Cari siapa yang user follow
    const following = await db.collection('follows')
      .find({ follower_id: userId })
      .toArray();
    const followingIds = following.map(f => f.following_id.toString());
    followingIds.push(userId.toString());
    
    // Saran: users yang belum di-follow
    const suggestions = await db.collection('users')
      .find({
        _id: { $nin: followingIds.map(id => new ObjectId(id)) }
      })
      .limit(10)
      .toArray();
    
    const suggData = suggestions.map(u => ({
      id: u._id.toString(),
      username: u.username,
      email: u.email
    }));
    
    res.json(suggData);
  } catch (err) {
    res.status(500).json([]);
  }
});

async function start() {
  await connectMongo();
  app.listen(PORT, () => {
    console.log(`✓ Server running on http://0.0.0.0:${PORT}`);
  });
}

start().catch(err => {
  console.error('Failed to start:', err);
  process.exit(1);
});
