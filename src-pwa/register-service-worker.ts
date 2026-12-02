import { Notify } from 'quasar';
import { register } from 'register-service-worker';

register(process.env.SERVICE_WORKER_FILE, {
  updated() {
    Notify.create({
      message: '发现新版本，点击刷新即可更新',
      color: 'primary',
      timeout: 0,
      actions: [
        {
          label: '刷新',
          color: 'white',
          handler: () => window.location.reload(),
        },
        {
          label: '稍后',
          color: 'white',
        },
      ],
    });
  },

  error(err) {
    console.error('Error during service worker registration:', err);
  },
});
