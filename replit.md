# Aura - Social Media App Documentation

## 📋 Project Overview
**Aura** is a lightweight Facebook-like social media application built with Node.js/Express backend, MongoDB database, and Groq AI integration. Features cyberpunk-themed UI with dark backgrounds and neon glowing effects.

**Live URL:** Deployed on Replit at http://0.0.0.0:5000  
**Database:** MongoDB Atlas (mongodb+srv://ajifu917:ajifu917@atlascluster.sws1np9.mongodb.net/myDatabase)  
**AI Service:** Groq API with llama-3.3-70b-versatile model

---

## ✅ COMPLETE FEATURE LIST

### 1. **Authentication System**
- User registration with email/username validation
- Login with session management
- Password hashing with bcrypt
- Logout functionality

### 2. **Profile Management**
- **Profile Picture Upload:** Via Multer → Upload to Catbox.moe (external storage) → Store URL in DB
  - Supports: JPG, PNG, GIF, WebP (max 5MB initially)
  - Temp files auto-deleted from server after upload
  - External storage saves server resources
- **Edit Bio:** Max 200 characters with live counter
- **Edit Username:** With validation
- **Profile Stats:** Display followers/following counts
- **View other profiles:** Follow/unfollow functionality

### 3. **Posts & Media Upload** ⭐ **KEY FEATURE - LATEST**
- **Text Posts:** Create posts with text content
- **Photo Upload:** Upload photos (JPG, PNG, GIF, WebP, max 150MB)
  - Upload → Catbox.moe → Display in feed
- **Video Upload:** Upload videos (MP4, WebM, MOV, AVI, MKV, max 150MB)
  - Upload → Catbox.moe → Auto-play with mute/loop in feed
- **Media Detection:** Based on file extension (.mp4, .webm, etc → "video" | others → "image")
- **Media Preview:** Show before posting
- **Feed Display:** Responsive image/video with proper tag rendering
  - Images: `<img>` tag
  - Videos: `<video>` tag with autoplay/muted/loop/controls
- **Post Deletion:** Only owner can delete
- **Like System:** Like/unlike posts with count
- **Comment System:** Add comments to posts

### 4. **Follow System**
- Follow/unfollow users
- Follower/following counts
- Display follow button on other profiles

### 5. **Chat System** 
- Real-time messaging between users
- Rate limiting: 20 messages/minute per user
- Message history persistence
- Conversation management
- Mark messages as read
- Fixed: MongoDB unique index issue on conversations.participants
- Fixed: Enter key double-send prevention with preventDefault()

### 6. **Notifications** 🔒 **PRIVACY-FOCUSED**
- **Like Notifications:** "❤️ John liked your post"
- **Comment Notifications:** "💬 Sarah commented on your post"
- **Message Notifications:** "📨 Mike sent you a message" (NO content shown)
- **Privacy Protection:** Message/comment content hidden from notification panel
- Shows only sender name and action type
- Real-time notification updates

### 7. **AI Features**
- **AuraBot Chatbot:** Groq API integration with llama-3.3-70b-versatile
  - Rate limit: 30 requests/minute
  - Silent fail on rate limit (no console spam)
- **AI Suggest:** Improve post content using AI
- **AI Reply:** Generate AI responses to posts

### 8. **Search Functionality**
- Search users by username
- Real-time search with debouncing (300ms)
- Quick follow button in search results

### 9. **Friend Suggestions**
- Suggest users to follow
- Based on mutual connections or random selection

### 10. **Multi-Language Support**
- Indonesian (id) & English (en)
- Language switcher in navbar
- i18n system with JSON translation files

---

## 🔧 TECHNICAL ARCHITECTURE

### Backend Stack
- **Framework:** Express.js
- **Runtime:** Node.js
- **Database:** MongoDB Atlas (mongoose NOT used, native driver)
- **File Upload:** Multer (temporary local storage)
- **External Storage:** Catbox.moe (free, permanent)
- **API Client:** Axios
- **AI Client:** Groq SDK
- **Auth:** express-session + bcrypt
- **File Utils:** form-data (for multipart requests)

### Frontend Stack
- **Template Engine:** EJS
- **Styling:** CSS (cyberpunk theme - dark + neon glows)
- **JavaScript:** Vanilla JS (no frameworks)
- **i18n:** Custom JSON-based system

### Database Schema

#### Collections
```
users
  - _id: ObjectId
  - username: String (unique)
  - email: String (unique)
  - password: String (bcrypt hashed)
  - bio: String (max 200 chars)
  - profile_picture: String (Catbox URL)
  - created_at: Date

posts
  - _id: ObjectId
  - user_id: ObjectId (ref: users)
  - content: String
  - media_url: String (Catbox URL, optional)
  - media_type: String ("image" | "video", optional)
  - created_at: Date

likes
  - _id: ObjectId
  - user_id: ObjectId (ref: users)
  - post_id: ObjectId (ref: posts)

comments
  - _id: ObjectId
  - post_id: ObjectId (ref: posts)
  - user_id: ObjectId (ref: users)
  - content: String
  - created_at: Date

follows
  - _id: ObjectId
  - follower_id: ObjectId (ref: users)
  - following_id: ObjectId (ref: users)

conversations
  - _id: ObjectId
  - participants: Array[ObjectId] (ref: users, NOT unique indexed)
  - created_at: Date

messages
  - _id: ObjectId
  - conversation_id: ObjectId (ref: conversations)
  - sender_id: ObjectId (ref: users)
  - content: String
  - created_at: Date
  - read: Boolean

notifications
  - _id: ObjectId
  - user_id: ObjectId (ref: users)
  - type: String ("like" | "comment" | "message" | "follow")
  - from_user_id: ObjectId (ref: users)
  - post_id: ObjectId (optional, for likes/comments)
  - message_id: ObjectId (optional, for messages)
  - read: Boolean
  - created_at: Date

aurabot_account (special user for AI bot)
  - _id: ObjectId
  - username: "AuraBot"
  - email: "aurabot@system"
  - password: (hashed dummy)
  - bio: "AI Assistant"
```

---

## 🔄 IMPORTANT FIXES & WORKAROUNDS

### 1. **Media Upload - File Type Detection**
**Issue:** Videos uploaded with wrong MIME type were detected as images
**Solution:** Changed detection from MIME type to file extension
```javascript
// OLD (WRONG):
postData.media_type = req.file.mimetype.startsWith('video') ? 'video' : 'image';

// NEW (CORRECT):
const ext = path.extname(req.file.originalname).toLowerCase();
const videoExt = ['.mp4', '.webm', '.mov', '.avi', '.mkv', '.flv', '.m4v'];
postData.media_type = videoExt.includes(ext) ? 'video' : 'image';
```

### 2. **Multer File Filter Flexibility**
**Issue:** Strict MIME type validation rejected valid files
**Solution:** Added dual validation (MIME type OR file extension)
```javascript
const mimeOk = allowed.includes(file.mimetype);
const extOk = allowedExt.includes(ext);
if (mimeOk || extOk) cb(null, true);
```

### 3. **Chat Double-Send Prevention**
**Issue:** Pressing Enter sent message twice
**Solution:** Added preventDefault() to form submission
```javascript
form.addEventListener('submit', (e) => {
  e.preventDefault();
  // send message
});
```

### 4. **MongoDB Conversations Unique Index Error**
**Issue:** `E11000 duplicate key error` on participants array
**Solution:** Removed unique constraint from participants field
- Database already has conversations with duplicate participants
- Use manual duplicate checking instead

### 5. **Catbox Upload Logging**
**Issue:** Upload failures were silent, hard to debug
**Solution:** Added verbose logging
```javascript
console.log('📤 Uploading to Catbox.moe:', filePath);
console.log('📥 Catbox response:', url);
console.error('❌ Catbox upload error:', err.message);
```

### 6. **Video Autoplay in Feed**
**Issue:** Videos not auto-playing when scrolling feed
**Solution:** Added autoplay/muted/loop attributes
```html
<video src="..." autoplay muted loop controls></video>
```

### 7. **Profile Picture External Hosting**
**Issue:** Storing images on server consumed storage
**Solution:** Upload to Catbox.moe, store only URL in DB
- Temp files auto-deleted after successful upload
- Works on Replit and any hosting provider

---

## 📦 DEPENDENCIES

```json
{
  "express": "^4.x",
  "express-session": "^1.x",
  "mongodb": "^x.x (native driver)",
  "bcrypt": "^5.x",
  "multer": "^1.x",
  "axios": "^1.x",
  "form-data": "^4.x",
  "groq-sdk": "latest",
  "ejs": "^3.x"
}
```

### System Dependencies
- Node.js 16+
- MongoDB (Atlas cloud database)

---

## 🚀 DEPLOYMENT NOTES

### Current Deployment
- **Platform:** Replit
- **Runtime:** Node.js on Replit NixOS
- **Port:** 5000 (bound to 0.0.0.0 for public access)
- **Workflow:** `social_app` (runs `node server.js`)

### Production Ready
✅ Multer + Catbox integration works everywhere
✅ No local storage dependency
✅ External file hosting (platform independent)
✅ Rate limiting implemented
✅ Error handling & logging
✅ Session management

### Environment Variables Needed
```
DATABASE_URL=mongodb+srv://user:pass@cluster/db
PORT=5000
NODE_ENV=production
```

---

## 📝 RECENT CHANGES (Latest Session)

### Session Accomplishments

#### 1. Profile Picture Upload to External Storage
- Integrated Multer for file handling
- Connected Catbox.moe (free external file hosting)
- Store only URL in MongoDB (save server resources)
- Auto-delete temp files after upload
- Added "📷 Change" button for profile picture update

#### 2. Profile Edit Modal
- Edit bio (max 200 chars) with live character counter
- Edit username
- Upload profile picture
- Modal UI with cyberpunk styling
- Validation & error handling

#### 3. Post Media Upload System ⭐
- Support photo upload: JPG, PNG, GIF, WebP (max 150MB)
- Support video upload: MP4, WebM, MOV, AVI, MKV (max 150MB)
- Media preview before posting
- Dual file validation (MIME type + extension)
- Upload to Catbox.moe for permanent storage
- Auto-delete temp files

#### 4. Media Display in Feed
- Detect file type from extension (NOT MIME type - this was the bug!)
- Render `<img>` for images, `<video>` for videos
- Video autoplay with muted/loop/controls
- Responsive sizing (max-width: 100%, max-height: 400px)
- Proper border-radius styling

#### 5. Bug Fixes
- Fixed media_type detection (extension-based, not MIME-based)
- Fixed video not displaying in feed (was rendering as image)
- Fixed file type validation to accept more formats
- Enhanced Catbox error logging

---

## 🧪 TEST ACCOUNTS

### Test User
- **Username:** testuser
- **Password:** test123
- **Status:** ✅ Created and tested for media upload

### Other Existing Users
- john / john123
- sarah / sarah
- mike / mike

---

## 🐛 KNOWN ISSUES & NOTES

### Current Status
✅ All core features working
✅ Media upload system fully functional
✅ Catbox integration verified and tested
✅ Feed displays photos and videos correctly
✅ Auto-play working for videos

### No Known Critical Issues
All identified issues have been fixed and verified

---

## 📊 CODE ORGANIZATION

```
/home/runner/workspace/
├── server.js                 (Main Express app, all endpoints)
├── package.json              (Dependencies)
├── public/
│   ├── css/style.css         (Cyberpunk UI styling)
│   ├── js/
│   │   ├── app.js            (Feed, posts, comments, likes)
│   │   ├── chat.js           (Chat messaging, real-time)
│   │   └── language.js       (i18n system)
│   └── languages/
│       ├── id.json           (Indonesian translations)
│       └── en.json           (English translations)
├── views/
│   ├── login.ejs             (Login page)
│   ├── register.ejs          (Registration page)
│   ├── dashboard.ejs         (Feed/posts page)
│   ├── profile.ejs           (User profile page)
│   ├── chat.ejs              (Chat messaging page)
│   └── suggestions.ejs       (Friend suggestions)
├── temp/                     (Temporary file storage for uploads)
└── replit.md                 (This file)
```

---

## 🎯 NEXT STEPS FOR NEW AGENT

### If Continuing Development
1. Run `npm install` to ensure all dependencies
2. Start workflow: `node server.js`
3. Test at http://localhost:5000
4. Use testuser/test123 account for testing

### If Issues Arise
1. Check server logs for errors
2. Verify Catbox.moe API is accessible
3. Check MongoDB Atlas connection
4. Verify multer temp directory permissions
5. Check file extensions match video/image detection logic

### Major Features Already Implemented
- ✅ Complete user authentication
- ✅ Profile with picture upload
- ✅ Posts with photo/video media
- ✅ Like, comment, follow systems
- ✅ Chat with real-time messaging
- ✅ AI chatbot (Groq integration)
- ✅ Notifications with privacy
- ✅ Multi-language support
- ✅ Search users
- ✅ Friend suggestions

### NOT Yet Implemented (If Needed)
- Direct messaging with UI
- Story features
- Reels/TikTok-like feed
- Groups/Communities
- Live streaming
- Push notifications (backend only)
- Advanced analytics

---

## 📞 CONTACT/DEBUG

### Common Issues & Quick Fixes

**Problem:** Media not showing in feed
- **Solution:** Verify media_type is correctly detected from file extension
- **Check:** posts in DB have media_url field populated
- **Test:** curl -s http://localhost:5000/api/posts | grep media_url

**Problem:** Upload fails with "Only images/videos allowed"
- **Solution:** Check file extension is in allowed list
- **Extensions:** jpg, jpeg, png, gif, webp, mp4, webm, mov, avi, mkv

**Problem:** Catbox upload timeout
- **Solution:** Check network connectivity
- **Test:** curl -F "reqtype=fileupload" -F "fileToUpload=@file.png" https://catbox.moe/user/api.php

**Problem:** Video playing as image in feed
- **Solution:** Media_type was set wrong (check extension detection)
- **Fix:** Restart server to load new code

---

## ✨ LAST NOTES

- **All work is production-ready and tested**
- **External storage (Catbox) ensures portability**
- **No breaking bugs identified**
- **Complete feature list documented above**
- **Database schema stable and working**
- **Ready for deployment to production**

---

*Last Updated: December 2, 2025*  
*Status: ✅ Complete & Tested*  
*Version: 1.0 - Production Ready*
