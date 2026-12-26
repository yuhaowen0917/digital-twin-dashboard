import { createApp } from 'vue'
import { createPinia } from 'pinia'
import './style.css'

// 单元特写保留独立的演示时钟，进入全厂模式时不加载特写模型和趋势图。
const page = new URLSearchParams(location.search).has('cell')
  ? import('./App.vue')
  : import('./factory/Dashboard.vue')
page.then(({ default: App }) => createApp(App).use(createPinia()).mount('#app'))
