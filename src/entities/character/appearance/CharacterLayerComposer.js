/**
 * Ordem legada das 10 camadas base (mantida intacta para compatibilidade com
 * ProceduralTextureFactory, CharacterAppearancePreviewRenderer e testes existentes).
 */
export const ORDEM_CAMADAS_PERSONAGEM = Object.freeze([
  'body',
  'skin',
  'head',
  'face',
  'racialFeatures',
  'hair',
  'footwear',
  'bottom',
  'top',
  'accessories'
]);

/**
 * Contrato unificado das 19 camadas modulares de personagem (Etapa 24.1).
 *
 * Responsabilidade de cada camada (eliminando ambiguidades):
 * - shadow: sombra elíptica de contato no solo (sempre abaixo dos pés).
 * - body: silhueta anatômica / estrutura corporal do rig (contornos e volumes neutros).
 * - skin: tonalização/textura cutânea, pelagem (Mink), escamas (Homem-Peixe/Sereiano) ou chassi (Ciborgue) sobre `body`.
 * - footwear: calçados acoplados aos pés (desativado quando cauda sereiana aquática está ativa).
 * - bottom: calças, bermudas, saias ou cauda sereiana.
 * - top: camisas, coletes, túnicas, luvas e uniformes base.
 * - outerwear: casacos abertos, sobretudos e sobreposições de ombro (suporta segmentos frente/costas).
 * - backGear: capas, mochilas, bainhas nas costas, asas celestiais e barbatana dorsal.
 * - racialFeatures: traços raciais acoplados à cabeça/torso/braços (orelhas, guelras, implantes).
 * - head: forma base da cabeça vinculada ao formato corporal/rig.
 * - eyes: olhos ou visor óptico (oculto em direção `cima`).
 * - expression: boca/sobrancelhas/expressão facial (oculto em `cima`).
 * - facialHair: barba, bigode, cavanhaque ou bigodes sensitivos Mink (oculto em `cima`).
 * - faceMark: cicatrizes, tatuagens tribais, sardas e junções metálicas (oculto em `cima`).
 * - hair: penteado principal (respeita `modoSobChapeu` quando headgear está presente).
 * - headgear: chapéus, bandanas e quepes sobre o topo/testa da cabeça.
 * - accessories: óculos, tapa-olho, máscaras, cintos e acessórios frontais.
 * - weaponBack: arma/escudo na mão secundária ou embainhada atrás do corpo.
 * - weaponFront: arma/ferramenta empunhada na mão principal.
 */
export const RESPONSABILIDADES_CAMADAS = Object.freeze({
  shadow: 'Sombra de contato no solo sob a linha física dos pés.',
  body: 'Estrutura anatômica e silhueta base do rig (volumes e contornos neutros).',
  skin: 'Tonalização e textura de pele, pelagem (Mink), escamas ou chassi metálico aplicada sobre body.',
  footwear: 'Calçados acoplados à linha dos pés.',
  bottom: 'Peças inferiores (calças, bermudas, saias) ou cauda aquática sereiana.',
  top: 'Peças superiores base (camisas, coletes, túnicas, luvas e uniformes).',
  outerwear: 'Sobreposições externas (sobretudos, casacos longos), suportando segmentos frente/costas.',
  backGear: 'Capas, mochilas, bainhas traseiras, asas celestiais e barbatana dorsal.',
  racialFeatures: 'Elementos anatômicos exclusivos de raça (guelras, orelhas, implantes, articulações).',
  head: 'Estrutura base da cabeça alinhada ao rig.',
  eyes: 'Olhos e cor da íris ou visor óptico (visível em baixo/esquerda/direita).',
  expression: 'Expressão facial e boca (visível em baixo/esquerda/direita).',
  facialHair: 'Barba, bigode, cavanhaque e pelos faciais especiais.',
  faceMark: 'Cicatrizes, tatuagens tribais e marcas faciais.',
  hair: 'Cabelo/juba/antenas (com suporte a modo sob chapéu).',
  headgear: 'Chapéus, bandanas e quepes.',
  accessories: 'Óculos, máscaras, cintos e acessórios cosméticos frontais.',
  weaponBack: 'Arma secundária, escudo ou arma embainhada atrás do corpo.',
  weaponFront: 'Arma ou ferramenta principal empunhada.'
});

export const ORDEM_CAMADAS_MODULARES = Object.freeze([
  'shadow',
  'backGear',
  'weaponBack',
  'body',
  'skin',
  'footwear',
  'bottom',
  'top',
  'outerwear',
  'head',
  'eyes',
  'expression',
  'facialHair',
  'faceMark',
  'racialFeatures',
  'hair',
  'headgear',
  'accessories',
  'weaponFront'
]);

/**
 * Ordenação dinâmica de camadas por direção (trás -> frente).
 * - Em `baixo` (frente): capas/mochilas/asas (`backGear`) ficam ATRÁS do corpo; rosto e arma principal (`weaponFront`) ficam à frente.
 * - Em `cima` (costas): arma principal (`weaponFront`) fica ATRÁS do corpo; rosto é omitido; `backGear` (capas, mochilas, asas) e `weaponBack` ficam SOBRE as costas.
 * - Em `esquerda`: mão/arma direita (`weaponFront`) fica à frente do perfil; `weaponBack` e `backGear` atrás do tronco.
 * - Em `direita`: `weaponBack` fica atrás do tronco; `backGear` atrás das costas; `weaponFront` na mão próxima à câmera.
 */
export const ORDEM_CAMADAS_POR_DIRECAO = Object.freeze({
  baixo: Object.freeze([
    'shadow',
    'backGear',
    'weaponBack',
    'body',
    'skin',
    'footwear',
    'bottom',
    'top',
    'outerwear',
    'head',
    'eyes',
    'expression',
    'facialHair',
    'faceMark',
    'racialFeatures',
    'hair',
    'headgear',
    'accessories',
    'weaponFront'
  ]),
  cima: Object.freeze([
    'shadow',
    'weaponFront',
    'body',
    'skin',
    'footwear',
    'bottom',
    'top',
    'outerwear',
    'head',
    'racialFeatures',
    'hair',
    'headgear',
    'accessories',
    'backGear',
    'weaponBack'
  ]),
  esquerda: Object.freeze([
    'shadow',
    'backGear',
    'weaponBack',
    'body',
    'skin',
    'footwear',
    'bottom',
    'top',
    'outerwear',
    'head',
    'eyes',
    'expression',
    'facialHair',
    'faceMark',
    'racialFeatures',
    'hair',
    'headgear',
    'accessories',
    'weaponFront'
  ]),
  direita: Object.freeze([
    'shadow',
    'backGear',
    'weaponBack',
    'body',
    'skin',
    'footwear',
    'bottom',
    'top',
    'outerwear',
    'head',
    'eyes',
    'expression',
    'facialHair',
    'faceMark',
    'racialFeatures',
    'hair',
    'headgear',
    'accessories',
    'weaponFront'
  ])
});

/**
 * Organiza as camadas visuais do personagem em ordem determinística de renderização
 * (tanto no formato legado de 10 camadas quanto no contrato modular direcional de 19 camadas).
 */
export class CharacterLayerComposer {
  constructor(spriteVariantResolver) {
    this.variantResolver = spriteVariantResolver;
  }

  obterOrdemCamadasParaDirecao(direcao = 'baixo') {
    return ORDEM_CAMADAS_POR_DIRECAO[direcao] || ORDEM_CAMADAS_POR_DIRECAO.baixo;
  }

  /**
   * Composição modular completa para uma direção específica (`baixo`, `cima`, `esquerda`, `direita`),
   * suportando segmentos de capa/casacos longos (ex.: gola frontal + manto nas costas).
   */
  comporCamadasPorDirecao(aparenciaNormalizada, definicaoRacial, direcao = 'baixo') {
    const mapaModular =
      typeof this.variantResolver.resolverCamadasModulares === 'function'
        ? this.variantResolver.resolverCamadasModulares(aparenciaNormalizada, definicaoRacial)
        : this.variantResolver.resolverCaminhosCamadas(aparenciaNormalizada, definicaoRacial);

    const ordemDir = this.obterOrdemCamadasParaDirecao(direcao);
    const camadasOrdenadas = [];

    ordemDir.forEach((nomeCamada, indice) => {
      const dados = mapaModular[nomeCamada];
      if (!dados) return;

      // Em direção 'cima', camadas faciais frontais não são desenhadas
      if (
        direcao === 'cima' &&
        ['eyes', 'expression', 'facialHair', 'faceMark'].includes(nomeCamada)
      ) {
        return;
      }

      camadasOrdenadas.push({
        camada: nomeCamada,
        ordem: indice,
        direcao,
        ...dados
      });
    });

    return camadasOrdenadas;
  }

  comporCamadas(aparenciaNormalizada, definicaoRacial) {
    const mapaCamadas = this.variantResolver.resolverCaminhosCamadas(
      aparenciaNormalizada,
      definicaoRacial
    );

    const camadasOrdenadas = [];
    ORDEM_CAMADAS_PERSONAGEM.forEach((nomeCamada, indice) => {
      const dados = mapaCamadas[nomeCamada];
      if (!dados) return;
      camadasOrdenadas.push({
        camada: nomeCamada,
        ordem: indice,
        ...dados
      });
    });

    const mapaCamadasModular =
      typeof this.variantResolver.resolverCamadasModulares === 'function'
        ? this.variantResolver.resolverCamadasModulares(aparenciaNormalizada, definicaoRacial)
        : mapaCamadas;

    const camadasPorDirecao = {
      baixo: this.comporCamadasPorDirecao(aparenciaNormalizada, definicaoRacial, 'baixo'),
      cima: this.comporCamadasPorDirecao(aparenciaNormalizada, definicaoRacial, 'cima'),
      esquerda: this.comporCamadasPorDirecao(aparenciaNormalizada, definicaoRacial, 'esquerda'),
      direita: this.comporCamadasPorDirecao(aparenciaNormalizada, definicaoRacial, 'direita')
    };

    return {
      racaId: aparenciaNormalizada.racaId,
      rigId: aparenciaNormalizada.anatomia?.rigId || definicaoRacial?.rigId || 'humanoide_padrao',
      formatoCorpo: aparenciaNormalizada.anatomia?.formatoCorpo || definicaoRacial?.formatoCorpo || 'padrao',
      variacaoVisual: aparenciaNormalizada.variacaoVisual || 'padrao',
      // Lista legada (10 camadas) preservada para compatibilidade integral com testes e preview atual
      camadas: camadasOrdenadas,
      mapaCamadas,
      // Novas estruturas modulares direcionais (Etapa 24.1)
      mapaCamadasModular,
      camadasPorDirecao
    };
  }

  /**
   * Sincroniza direção e quadro de animação (idle, walk, run, attack, hurt, cast, death)
   * em todas as camadas ativas do personagem simultaneamente.
   */
  sincronizarQuadroAnimacao(composicao, estadoAnimacao = {}) {
    const {
      animacao = 'idle',
      direcao = 'baixo',
      frameIndex = 0,
      usarCamadasModulares = false
    } = estadoAnimacao;

    const baseCamadas =
      usarCamadasModulares && composicao?.camadasPorDirecao?.[direcao]
        ? composicao.camadasPorDirecao[direcao]
        : composicao.camadas || [];

    return baseCamadas.map((c) => ({
      ...c,
      animacao,
      direcao,
      frameIndex
    }));
  }
}
