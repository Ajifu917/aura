const postBtn = document.getElementById('postBtn');
const aiSuggestBtn = document.getElementById('aiSuggestBtn');
const postContent = document.getElementById('postContent');
const searchInput = document.getElementById('searchInput');
const searchResults = document.getElementById('searchResults');

console.log('🚀 Aura App Loaded');

// Search functionality
let searchTimeout;
if (searchInput) {
    searchInput.addEventListener('input', async () => {
        console.log('🔍 Search input:', searchInput.value);
        clearTimeout(searchTimeout);
        const q = searchInput.value.trim();
        
        if (q.length < 2) {
            searchResults.innerHTML = '';
            return;
        }
        
        searchTimeout = setTimeout(async () => {
            try {
                console.log('🔍 Searching for:', q);
                const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
                const users = await res.json();
                console.log('✅ Search results:', users);
                
                searchResults.innerHTML = users.map(u => `
                    <div class="search-result">
                        <a href="/profile/${u.username}">${u.username}</a>
                        <button class="follow-mini-btn ${u.following ? 'following' : ''}" data-user="${u.id}">
                            ${u.following ? '✓' : '+'}
                        </button>
                    </div>
                `).join('');
                
                document.querySelectorAll('.follow-mini-btn').forEach(btn => {
                    btn.addEventListener('click', async (e) => {
                        e.preventDefault();
                        const userId = btn.dataset.user;
                        console.log('👥 Following user:', userId);
                        const res = await fetch(`/api/follow/${userId}`, { method: 'POST' });
                        const data = await res.json();
                        console.log('✅ Follow response:', data);
                        btn.textContent = data.following ? '✓' : '+';
                        btn.classList.toggle('following', data.following);
                    });
                });
            } catch (err) {
                console.error('❌ Search error:', err);
            }
        }, 300);
    });
    
    document.addEventListener('click', (e) => {
        if (e.target !== searchInput && !e.target.closest('.search-results')) {
            searchResults.innerHTML = '';
        }
    });
}

let selectedMedia = null;
const mediaInput = document.getElementById('mediaInput');
const mediaLabel = document.querySelector('.media-upload-label');
const mediaPreview = document.getElementById('mediaPreview');
const previewImg = document.getElementById('previewImg');
const previewVideo = document.getElementById('previewVideo');
const removeMediaBtn = document.getElementById('removeMediaBtn');

if (mediaLabel) {
    mediaLabel.addEventListener('click', () => mediaInput?.click());
    mediaInput?.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 150 * 1024 * 1024) return alert('File max 150MB!');
        selectedMedia = file;
        const reader = new FileReader();
        reader.onload = (event) => {
            const url = event.target.result;
            if (file.type.startsWith('video')) {
                previewImg.style.display = 'none';
                previewVideo.style.display = 'block';
                previewVideo.src = url;
            } else {
                previewVideo.style.display = 'none';
                previewImg.style.display = 'block';
                previewImg.src = url;
            }
            mediaPreview.style.display = 'block';
        };
        reader.readAsDataURL(file);
    });
    removeMediaBtn?.addEventListener('click', () => {
        selectedMedia = null;
        mediaInput.value = '';
        mediaPreview.style.display = 'none';
    });
}

if (postBtn) {
    postBtn.addEventListener('click', async () => {
        console.log('📝 Post button clicked');
        if (!postContent.value.trim() && !selectedMedia) return alert('Write something or upload media!');
        
        postBtn.disabled = true;
        postBtn.textContent = 'Posting...';
        
        try {
            const formData = new FormData();
            formData.append('content', postContent.value);
            if (selectedMedia) formData.append('media', selectedMedia);
            
            const res = await fetch('/api/post', { 
                method: 'POST',
                credentials: 'include',
                body: formData
            });
            console.log('📝 Post response status:', res.status);
            if (!res.ok) {
                const errorData = await res.json();
                console.error('📝 Post error response:', errorData);
                throw new Error(errorData.error || 'Post failed');
            }
            postContent.value = '';
            selectedMedia = null;
            mediaInput.value = '';
            mediaPreview.style.display = 'none';
            console.log('✅ Post created successfully');
            loadPosts();
        } catch (err) {
            console.error('❌ Post error:', err);
            alert('Failed to post: ' + err.message);
        }
        
        postBtn.disabled = false;
        postBtn.textContent = '📝 Post';
    });
    
    aiSuggestBtn.addEventListener('click', async () => {
        console.log('✨ AI Suggest button clicked');
        console.log('📄 Current post content:', postContent.value);
        if (!postContent.value.trim()) return alert('Write something first!');
        
        aiSuggestBtn.disabled = true;
        aiSuggestBtn.textContent = '✨ Improving...';
        
        try {
            console.log('🤖 Sending AI suggest request...');
            const payload = { content: postContent.value };
            console.log('📤 Payload:', payload);
            
            const res = await fetch('/api/ai/suggest', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            
            console.log('📥 AI Response status:', res.status);
            console.log('📥 AI Response headers:', res.headers);
            
            if (!res.ok) {
                const errorText = await res.text();
                console.error('❌ AI Error response:', res.status, errorText);
                throw new Error(`AI failed with status ${res.status}`);
            }
            
            const data = await res.json();
            console.log('✅ AI Suggest response:', data);
            postContent.value = data.suggestion || postContent.value;
            console.log('✨ Post improved:', postContent.value);
        } catch (err) {
            console.error('❌ AI suggest error:', err);
            alert('AI service error: ' + err.message);
        }
        
        aiSuggestBtn.disabled = false;
        aiSuggestBtn.textContent = '✨ AI Suggest';
    });
}

async function loadPosts() {
    try {
        console.log('📰 Loading posts...');
        const res = await fetch('/api/posts', {
            credentials: 'include'
        });
        console.log('📰 Posts API response status:', res.status);
        if (!res.ok) {
            console.log('Posts API error:', res.status);
            return;
        }
        const posts = await res.json();
        console.log('✅ Posts loaded:', posts.length, 'posts');
        
        const feed = document.getElementById('feed');
        if (!feed) return;
        
        if (!Array.isArray(posts) || posts.length === 0) {
            feed.innerHTML = '<div style="text-align: center; padding: 40px; color: #999;"><p>📝 No posts yet</p><p>Be the first to post!</p></div>';
            return;
        }
        
        feed.innerHTML = '';
        
        for (const post of posts) {
            try {
                const commentsRes = await fetch(`/api/comments/${post.id}`);
                const comments = commentsRes.ok ? await commentsRes.json() : [];
                
                const postEl = document.createElement('div');
                postEl.className = 'post';
                
                const timeAgo = getTimeAgo(post.created_at);
                
                postEl.innerHTML = `
                    <div class="post-header">
                        <div class="post-user">
                            <div class="avatar"></div>
                            <div>
                                <a href="/profile/${post.username}" style="text-decoration: none;">
                                    <strong>${post.username}</strong>
                                </a>
                                <div class="time">${timeAgo}</div>
                            </div>
                        </div>
                        ${post.is_own ? `<button class="delete-btn" onclick="deletePost('${post.id}')">🗑️</button>` : ''}
                    </div>
                    
                    <div class="post-content">
                        ${post.content}
                    </div>
                    
                    ${post.media_url ? `
                        <div class="post-media" style="margin: 10px 0; text-align: center;">
                            ${post.media_type === 'video' 
                                ? `<video src="${post.media_url}" style="max-width: 100%; max-height: 400px; border-radius: 8px;" autoplay muted loop controls></video>`
                                : `<img src="${post.media_url}" style="max-width: 100%; max-height: 400px; border-radius: 8px; object-fit: cover;">`
                            }
                        </div>
                    ` : ''}
                    
                    <div class="post-actions">
                        <span class="action like-btn ${post.liked ? 'liked' : ''}" data-post="${post.id}">
                            ${post.liked ? '❤️' : '🤍'} <span>${post.likes_count}</span>
                        </span>
                        <span class="action comment-btn" data-post="${post.id}">
                            💬 <span>Comment</span>
                        </span>
                        <span class="action ai-reply-btn" data-post="${post.id}">
                            🤖 <span>AI Reply</span>
                        </span>
                    </div>
                    
                    <div class="comments" id="comments-${post.id}">
                        ${comments.map(c => `
                            <div class="comment">
                                <div class="comment-avatar"></div>
                                <div class="comment-body">
                                    <div class="comment-author">${c.username}</div>
                                    <div class="comment-text">${c.content}</div>
                                </div>
                            </div>
                        `).join('')}
                        
                        <div class="comment-form">
                            <input type="text" placeholder="Write a comment..." data-post="${post.id}" class="comment-input">
                            <button class="comment-submit" data-post="${post.id}">💬 Reply</button>
                        </div>
                    </div>
                `;
                feed.appendChild(postEl);
            } catch (err) {
                console.log('Error loading post:', err);
            }
        }
        
        setupEventListeners();
    } catch (err) {
        console.error('Load posts error:', err);
    }
}

function setupEventListeners() {
    console.log('🔗 Setting up event listeners');
    document.querySelectorAll('.like-btn').forEach(btn => {
        btn.removeEventListener('click', handleLike);
        btn.addEventListener('click', handleLike);
    });
    
    document.querySelectorAll('.comment-submit').forEach(btn => {
        btn.removeEventListener('click', handleComment);
        btn.addEventListener('click', handleComment);
    });
    
    document.querySelectorAll('.ai-reply-btn').forEach(btn => {
        btn.removeEventListener('click', handleAIReply);
        btn.addEventListener('click', handleAIReply);
    });
}

async function handleLike(e) {
    const postId = e.currentTarget.dataset.post;
    const btn = e.currentTarget;
    console.log('❤️ Liking post:', postId);
    try {
        const res = await fetch(`/api/like/${postId}`, { 
            method: 'POST',
            credentials: 'include'
        });
        if (!res.ok) {
            const error = await res.json();
            throw new Error(error.error || 'Like failed');
        }
        const data = await res.json();
        console.log('✅ Like response:', data);
        btn.textContent = `${data.liked ? '❤️' : '🤍'} ${data.likes}`;
        btn.classList.toggle('liked', data.liked);
    } catch (err) {
        console.error('❌ Like error:', err.message);
    }
}

async function handleComment(e) {
    const postId = e.currentTarget.dataset.post;
    const input = document.querySelector(`input[data-post="${postId}"]`);
    console.log('💬 Comment on post:', postId, 'content:', input.value);
    if (!input.value.trim()) return;
    
    try {
        const res = await fetch(`/api/comment/${postId}`, { 
            method: 'POST', 
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ content: input.value })
        });
        if (!res.ok) throw new Error('Comment failed');
        console.log('✅ Comment posted');
        input.value = '';
        loadPosts();
    } catch (err) {
        console.error('Comment error:', err);
    }
}

async function handleAIReply(e) {
    const btn = e.currentTarget;
    const postId = btn.dataset.post;
    console.log('🤖 AI Reply on post:', postId);
    btn.disabled = true;
    btn.textContent = '🤖 Generating...';
    
    try {
        console.log('📤 Sending AI reply request...');
        const res = await fetch('/api/ai/reply', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ post_id: postId })
        });
        console.log('📥 AI Reply response status:', res.status);
        if (!res.ok) throw new Error('AI reply failed');
        const data = await res.json();
        console.log('✅ AI Reply response:', data);
        const input = document.querySelector(`input[data-post="${postId}"]`);
        if (input) input.value = data.reply;
    } catch (err) {
        console.error('AI reply error:', err);
    }
    
    btn.disabled = false;
    btn.textContent = '🤖 AI Reply';
}

function getTimeAgo(date) {
    const now = new Date();
    const then = new Date(date);
    const diff = Math.floor((now - then) / 1000);
    
    if (diff < 60) return 'now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
}

function deletePost(postId) {
    console.log('🗑️ Deleting post:', postId);
    const modal = document.getElementById('deleteModal');
    const cancelBtn = document.getElementById('cancelBtn');
    const confirmBtn = document.getElementById('confirmBtn');
    
    modal.style.display = 'flex';
    
    const handleConfirm = async () => {
        modal.style.display = 'none';
        cancelBtn.removeEventListener('click', handleCancel);
        confirmBtn.removeEventListener('click', handleConfirm);
        
        try {
            const res = await fetch(`/api/post/${postId}`, { 
                method: 'DELETE',
                credentials: 'include'
            });
            if (!res.ok) throw new Error('Delete failed');
            console.log('✅ Post deleted');
            loadPosts();
        } catch (err) {
            console.error('Delete error:', err);
        }
    };
    
    const handleCancel = () => {
        modal.style.display = 'none';
        cancelBtn.removeEventListener('click', handleCancel);
        confirmBtn.removeEventListener('click', handleConfirm);
    };
    
    cancelBtn.addEventListener('click', handleCancel);
    confirmBtn.addEventListener('click', handleConfirm);
}

// NOTIFICATION SYSTEM
async function loadNotifications() {
  try {
    const res = await fetch('/api/notifications', { credentials: 'include' });
    if (!res.ok) return;
    const notifs = await res.json();
    
    const countRes = await fetch('/api/unread-count', { credentials: 'include' });
    if (countRes.ok) {
      const data = await countRes.json();
      const badge = document.getElementById('notifCount');
      if (data.unread_count > 0) {
        badge.textContent = data.unread_count > 99 ? '99+' : data.unread_count;
        badge.style.display = 'inline';
      } else {
        badge.style.display = 'none';
      }
    }
    
    const notifList = document.getElementById('notifList');
    if (!notifs || notifs.length === 0) {
      notifList.innerHTML = '<div style="padding:20px;color:#999;text-align:center;">📭 No notifications</div>';
      return;
    }
    
    notifList.innerHTML = '<div class="notif-mark-all"><button id="markAllReadBtn" class="mark-all-btn">✓ Mark All as Read</button></div>' + 
      notifs.map(n => {
        let action = '';
        let readClass = n.read ? 'notif-read' : 'notif-unread';
        
        if (n.type === 'message') {
          action = `data-type="message" data-user="${n.related_user_id}" onclick="navigateFromNotif('message', '${n.related_user_id}')"`;
        } else if (n.type === 'comment') {
          action = `data-type="comment" data-post="${n.related_post_id}" onclick="navigateFromNotif('comment', '${n.related_post_id}')"`;
        } else if (n.type === 'follow') {
          action = `data-type="follow" data-user="${n.related_user_id}" onclick="navigateFromNotif('follow', '${n.related_user_id}')"`;
        }
        
        return `
          <div class="notif-item clickable-notif ${readClass}" ${action} style="cursor: pointer;">
            <div class="notif-message">${n.message}</div>
            <div class="notif-time">${new Date(n.created_at).toLocaleString('id-ID')}</div>
          </div>
        `;
      }).join('');
    
    // Add event listeners for all notification items
    document.querySelectorAll('.clickable-notif').forEach(item => {
      item.addEventListener('mouseenter', () => {
        item.style.backgroundColor = 'rgba(255, 0, 255, 0.1)';
      });
      item.addEventListener('mouseleave', () => {
        item.style.backgroundColor = 'transparent';
      });
    });
    
    // Mark all as read button
    const markAllBtn = document.getElementById('markAllReadBtn');
    if (markAllBtn) {
      markAllBtn.addEventListener('click', async () => {
        try {
          const res = await fetch('/api/notifications/mark-all-read', {
            method: 'POST',
            credentials: 'include'
          });
          if (res.ok) {
            loadNotifications();
          }
        } catch (err) {
          console.error('Mark all as read error:', err);
        }
      });
    }
    
  } catch (err) {
    console.error('Load notifications error:', err);
  }
}

function navigateFromNotif(type, id) {
  closeNotifPanel();
  
  if (type === 'message') {
    // Navigate to chat with that user
    window.location.href = '/chat';
    setTimeout(() => {
      // After page loads, trigger chat opening
      if (window.openChat) {
        window.openChat(id, '');
      }
    }, 500);
  } else if (type === 'comment') {
    // Navigate to feed (post will be visible) 
    window.location.href = '/';
  } else if (type === 'follow') {
    // Navigate to suggestions or user profile
    window.location.href = '/suggestions';
  }
}

function toggleNotifPanel() {
  const panel = document.getElementById('notifPanel');
  panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
  if (panel.style.display === 'block') loadNotifications();
}

function closeNotifPanel() {
  document.getElementById('notifPanel').style.display = 'none';
}

if (document.getElementById('notifBell')) {
  document.getElementById('notifBell').addEventListener('click', toggleNotifPanel);
  loadNotifications();
  setInterval(loadNotifications, 10000);
}

if (document.getElementById('feed')) {
    loadPosts();
    setInterval(loadPosts, 15000);
}
