let currentUserId = null;
let currentConversation = null;
let messageRefreshInterval = null;
let lastMessages = [];
let lastConversations = [];

async function initChat() {
  try {
    const res = await fetch('/api/me', { credentials: 'include' });
    if (res.ok) {
      const data = await res.json();
      currentUserId = data.user_id;
    }
  } catch (err) {
    console.error('Init error:', err);
  }
  loadConversations();
  setInterval(() => loadConversations(), 10000);
}

async function loadConversations() {
  try {
    const res = await fetch('/api/conversations', { credentials: 'include' });
    if (!res.ok) return;
    
    const conversations = await res.json();
    const convList = document.getElementById('conversationsList');
    
    // Hanya update jika ada perubahan
    const newJson = JSON.stringify(conversations);
    const oldJson = JSON.stringify(lastConversations);
    if (newJson === oldJson) return;
    
    lastConversations = conversations;
    
    if (!conversations || conversations.length === 0) {
      convList.innerHTML = '<p style="padding: 20px; color: #999;">📭 Tidak ada pesan</p>';
      return;
    }
    
    convList.innerHTML = conversations.map(conv => `
      <div class="conversation-item" data-user-id="${conv.other_user_id}" onclick="openChat('${conv.other_user_id}', '${conv.other_user_username}')">
        <div class="conv-avatar"></div>
        <div class="conv-info">
          <div class="conv-username">${conv.other_user_username}</div>
          <div class="conv-preview">${conv.last_message.substring(0, 40)}...</div>
        </div>
        <div class="conv-time">${getTimeAgo(conv.last_message_at)}</div>
      </div>
    `).join('');
  } catch (err) {
    console.error('Load conversations error:', err);
  }
}

async function openChat(userId, username) {
  currentConversation = userId;
  document.getElementById('chatTitle').textContent = `💬 ${username}`;
  document.getElementById('chatHeader').style.display = 'block';
  document.getElementById('selectChat').style.display = 'none';
  document.getElementById('chatInput').style.display = 'flex';
  
  document.querySelectorAll('.conversation-item').forEach(item => {
    item.classList.remove('active');
  });
  document.querySelector(`[data-user-id="${userId}"]`)?.classList.add('active');
  
  loadMessages();
  
  if (messageRefreshInterval) clearInterval(messageRefreshInterval);
  messageRefreshInterval = setInterval(() => loadMessages(), 5000); // Ubah dari 2000 ke 5000
}

async function loadMessages() {
  if (!currentConversation) return;
  
  try {
    const res = await fetch(`/api/messages/${currentConversation}`, { credentials: 'include' });
    if (!res.ok) return;
    
    const messages = await res.json();
    const area = document.getElementById('messagesArea');
    
    // Cek apakah ada perubahan
    const newJson = JSON.stringify(messages);
    const oldJson = JSON.stringify(lastMessages);
    if (newJson === oldJson) return;
    
    lastMessages = messages;
    
    if (!messages || messages.length === 0) {
      area.innerHTML = '<div style="text-align: center; padding: 40px; color: #999;">📨 Mulai percakapan pertama</div>';
      return;
    }
    
    // Smooth scroll - hanya append pesan baru, bukan re-render semua
    const wasAtBottom = area.scrollTop + area.clientHeight >= area.scrollHeight - 50;
    
    area.innerHTML = messages.map(msg => {
      const isOwn = msg.sender_id === currentUserId;
      return `
        <div class="message ${isOwn ? 'own' : 'other'}">
          <div class="message-content">${escapeHtml(msg.content)}</div>
          <div class="message-time">${new Date(msg.created_at).toLocaleTimeString('id-ID', {hour: '2-digit', minute: '2-digit'})}</div>
        </div>
      `;
    }).join('');
    
    // Auto-scroll ke bawah jika user di bawah
    if (wasAtBottom) {
      area.scrollTop = area.scrollHeight;
    }
  } catch (err) {
    console.error('Load messages error:', err);
  }
}

let isSending = false;

async function sendMessage() {
  if (isSending) return;
  
  const input = document.getElementById('messageInput');
  const content = input.value.trim();
  
  if (!content || !currentConversation) return;
  
  isSending = true;
  try {
    const res = await fetch('/api/message/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ recipient_id: currentConversation, content })
    });
    
    if (!res.ok) throw new Error('Send failed');
    
    input.value = '';
    loadMessages();
    loadConversations();
  } catch (err) {
    console.error('Send message error:', err);
  } finally {
    isSending = false;
  }
}

function getTimeAgo(date) {
  const now = new Date();
  const then = new Date(date);
  const diff = Math.floor((now - then) / 1000);
  
  if (diff < 60) return 'now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

function escapeHtml(text) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
  return text.replace(/[&<>"']/g, m => map[m]);
}

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  const otherUserId = params.get('user');
  
  loadConversations();
  
  if (otherUserId) {
    const userRes = await fetch(`/api/user/${otherUserId}`, { credentials: 'include' });
    if (userRes.ok) {
      const user = await userRes.json();
      openChat(otherUserId, user.username);
    }
  }
  
  document.getElementById('sendBtn').addEventListener('click', sendMessage);
  document.getElementById('messageInput').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      sendMessage();
    }
  });
  
  setInterval(loadConversations, 10000); // Ubah dari 5000 ke 10000
});
