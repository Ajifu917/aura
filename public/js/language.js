let currentLanguage = localStorage.getItem('aura_language') || 'id';
let translations = {};

async function initLanguage() {
  await loadLanguage(currentLanguage);
  updateLanguageSelector();
  updatePageLanguage();
}

async function loadLanguage(lang) {
  try {
    const res = await fetch(`/languages/${lang}.json`);
    translations = await res.json();
    currentLanguage = lang;
    localStorage.setItem('aura_language', lang);
  } catch (err) {
    console.error('Language load error:', err);
  }
}

function t(key) {
  const keys = key.split('.');
  let value = translations;
  for (const k of keys) {
    value = value?.[k];
  }
  return value || key;
}

function changeLanguage(lang) {
  loadLanguage(lang).then(() => {
    location.reload();
  });
}

function updateLanguageSelector() {
  const selector = document.getElementById('languageSelector');
  if (selector) {
    selector.value = currentLanguage;
  }
}

function updatePageLanguage() {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    const translated = t(key);
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      el.placeholder = translated;
    } else {
      el.textContent = translated;
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const selector = document.getElementById('languageSelector');
  if (selector) {
    selector.addEventListener('change', (e) => {
      changeLanguage(e.target.value);
    });
  }
});
