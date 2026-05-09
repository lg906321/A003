import { defineStore } from 'pinia';
import { ref } from 'vue';

const API_BASE = '/api';

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

export const useUserStore = defineStore('user', () => {
  const user = ref(JSON.parse(localStorage.getItem('user') || 'null'));
  const token = ref(localStorage.getItem('token') || '');

  async function login(name, email) {
    const data = await apiRequest(`${API_BASE}/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ name, email }),
    });
    user.value = data.user;
    token.value = data.token;
    localStorage.setItem('user', JSON.stringify(data.user));
    localStorage.setItem('token', data.token);
    return data;
  }

  async function loginAsGuest(name) {
    const data = await apiRequest(`${API_BASE}/auth/guest`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
    user.value = data.user;
    token.value = data.token;
    localStorage.setItem('user', JSON.stringify(data.user));
    localStorage.setItem('token', data.token);
    return data;
  }

  function logout() {
    user.value = null;
    token.value = '';
    localStorage.removeItem('user');
    localStorage.removeItem('token');
  }

  return {
    user,
    token,
    login,
    loginAsGuest,
    logout,
  };
});
