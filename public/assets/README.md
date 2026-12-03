# Biblioteca de Assets — Lendas do Novo Mundo (Etapa 22.1)

Diretório raiz público de recursos gráficos em **Pixel Art HD Top-Down** (servido como `assets/...` pelo Vite, Electron e Capacitor Android).

## Estrutura Oficial
- `tilesets/` — Tilesets base 32×32 por bioma (`tropical`, `urban`, `desert`, `snow`, `volcanic`, `autumn`, `sky`, `ocean`)
- `terrains/` — Bordas orgânicas, transições de costa/caminho e água (`transitions`, `water`, `paths`)
- `vegetation/` — Relva, arbustos, flores e samambaias (`grass`, `bushes`, `flowers`, `ferns`)
- `trees/` — Árvores e palmeiras multi-tile com copas maiores que a colisão do tronco (`tropical`, `palms`, `pine`, `autumn`)
- `buildings/` — Construções multi-tile canônicas e modulares (`foosha`, `marine`, `ports`, `houses`, `shops`)
- `objects/` — Objetos e decoração de vila, porto, interiores e rochas (`village`, `port`, `interior`, `rocks`)
- `characters/` — Spritesheets dos personagens jogáveis
- `npcs/` — Spritesheets de moradores, mercadores e treinadores
- `enemies/` — Spritesheets de inimigos, patrulhas e chefes
- `ships/` — Embarcações navegáveis e modelos de combate naval
- `effects/` — Efeitos ambientais, água e VFX (`ambient`, `combat`, `water`)
- `animations/` — Folhas de animação ambiental (ondas, bandeiras, chamas, moinhos)
- `portraits/` — Retratos de diálogo
- `ui/` — Ícones, molduras e elementos de interface

## Regras
1. Todos os arquivos devem ser **PNG-32 com transparência** quando aplicável.
2. Nunca coloque arquivos falsos compostos por retângulos geométricos aqui como se fossem arte definitiva.
3. Todo recurso definitivo adicionado deve corresponder ao caminho declarado em `src/data/assets/asset_manifest.json` (sempre relativo a `public/`, começando com `assets/...`).
4. Consulte `docs/GUIA_DE_ASSETS.md` para dimensões, pontos de ancoragem e convenções de nomenclatura.
