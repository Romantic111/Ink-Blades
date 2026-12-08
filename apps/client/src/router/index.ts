import { createRouter, createWebHashHistory } from 'vue-router';
import LoginView from '@/views/LoginView.vue';
import PopoutChatView from '@/views/PopoutChatView.vue';
import WorkspaceView from '@/views/WorkspaceView.vue';
import { useAuthStore } from '@/stores/auth';
import { useConversationsStore } from '@/stores/conversations';

export const router = createRouter({
  // Tauri 本地打包采用 hash 路由，确保双端路径跳转无 404
  history: createWebHashHistory(),
  routes: [
    { path: '/login', name: 'login', component: LoginView },
    { path: '/popout/:key', name: 'popout', component: PopoutChatView, meta: { requiresAuth: true } },
    { path: '/', name: 'workspace', component: WorkspaceView, meta: { requiresAuth: true } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

router.beforeEach(async to => {
  const auth = useAuthStore();
  if (!auth.initialized) {
    await auth.restoreSession();
  }
  if (to.name === 'workspace' && auth.user) {
    await useConversationsStore().restoreSnapshot();
  }
  if (to.meta.requiresAuth && !auth.user) {
    return { name: 'login' };
  }
  if (to.name === 'login' && auth.user) {
    return { name: 'workspace' };
  }
  return true;
});
