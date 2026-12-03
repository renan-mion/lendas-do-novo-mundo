import { vi } from 'vitest';

vi.mock('phaser', () => {
  class MockScene {
    constructor(config = {}) {
      this.sys = { settings: { key: config?.key || 'MockScene' } };
      this.events = { once: vi.fn(), on: vi.fn(), off: vi.fn() };
      this.registry = { get: vi.fn(), set: vi.fn() };
      this.scale = { width: 960, height: 540 };
    }
  }
  const PhaserMock = {
    AUTO: 0,
    Scene: MockScene,
    Game: vi.fn(() => ({
      scene: { start: vi.fn(), stop: vi.fn(), isActive: vi.fn(() => false), getScene: vi.fn() },
      registry: { set: vi.fn(), get: vi.fn() },
      destroy: vi.fn()
    })),
    Scale: { FIT: 1, RESIZE: 3, CENTER_BOTH: 1 },
    Scenes: { Events: { SHUTDOWN: 'shutdown' } },
    Input: { Keyboard: { KeyCodes: { W: 87, S: 83, A: 65, D: 68, E: 69, SPACE: 32, F: 70 } } },
    Display: { Color: { HexStringToColor: (hex) => ({ color: Number.parseInt(String(hex || '#ffffff').replace('#', ''), 16) || 0xffffff }) } }
  };
  return { default: PhaserMock, ...PhaserMock };
});

if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: false,
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    drawImage: vi.fn(),
    getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(16) })),
    putImageData: vi.fn(),
    createImageData: vi.fn(() => ({ data: new Uint8ClampedArray(16) }))
  }));
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => 'data:image/png;base64,iVBORw0KGgo=');
}
