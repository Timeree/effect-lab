// 线上与离线版共用同一个 bundle，特效库只打包一次。Worker 不执行 DOM 入口。
import '../effects/index.js';
import { useWorkerScript } from './worker-client.js';
import { serveRenderer } from './render-worker.js';

if (typeof document === 'undefined') {
  serveRenderer();
} else {
  // tools/build.mjs 在外层提供有名字的闭包；直接加载源码时保留无 Worker 路径。
  if (typeof effectLabBundle === 'function') useWorkerScript(effectLabBundle);
  import('./app.js');
}
