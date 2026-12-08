// @ts-nocheck
import { MelodiRouter } from '/static/base/melodiJS/index.js';

const EmptyView = { template: '<div></div>' };

export const router = new MelodiRouter({
  mode: 'hash',
  routes: [
    { path: '/', name: 'media-root', component: EmptyView },
    { path: '/all', name: 'media-all', component: EmptyView },
    { path: '/image', name: 'media-image', component: EmptyView },
    { path: '/document', name: 'media-document', component: EmptyView },
    { path: '/other', name: 'media-other', component: EmptyView },
    { path: '*', name: 'media-fallback', component: EmptyView },
  ],
});
