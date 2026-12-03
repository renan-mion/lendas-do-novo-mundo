import { LendasGameApp } from './core/Game.js';
import { eventBus } from './core/EventBus.js';
import { GameHudController } from './ui/panels/GameHudController.js';
import { ResponsiveLayoutManager } from './ui/responsive/ResponsiveLayoutManager.js';

document.addEventListener('DOMContentLoaded', () => {
  const app = new LendasGameApp({ parentId: 'phaser-container' });
  const responsive = new ResponsiveLayoutManager(app.platformManager, eventBus);
  app.responsiveLayout = responsive;

  const hud = new GameHudController(app, eventBus);
  app.hudController = hud;

  responsive.iniciar();
  hud.iniciar();
  app.iniciar();
});
