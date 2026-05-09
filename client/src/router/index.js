import { createRouter, createWebHistory } from 'vue-router';
import Login from '../views/Login.vue';
import Editor from '../views/Editor.vue';

const routes = [
  {
    path: '/',
    name: 'Login',
    component: Login,
  },
  {
    path: '/editor/:documentId?',
    name: 'Editor',
    component: Editor,
    meta: { requiresAuth: true },
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach((to, from, next) => {
  const user = localStorage.getItem('user');
  if (to.meta.requiresAuth && !user) {
    next('/');
  } else {
    next();
  }
});

export default router;
