import fushaJson from '../../data/world/islands/fusha.json';
import shellsTownJson from '../../data/world/islands/shells_town.json';
import mundoJson from '../../data/world/mundo_one_piece.json';
import { IslandDefinition } from './IslandDefinition.js';
import { IslandSizeResolver } from './IslandSizeResolver.js';
import { EVENTOS_ILHA } from './IslandEvents.js';

const CATALOGO_ILHAS_DETALHADAS = {
  foosha_village: fushaJson,
  shells_town: shellsTownJson
};

/**
 * Carrega e valida definições de ilhas a partir de arquivos JSON dedicados,
 * ou sintetiza definições compatíveis para ilhas catalogadas em mundo_one_piece.json.
 */
export class IslandLoader {
  constructor(registry, sizeResolver = new IslandSizeResolver(), bus = null) {
    this.registry = registry;
    this.sizeResolver = sizeResolver;
    this.bus = bus;
  }

  carregarCatalogoPadrao() {
    for (const dadosBrutos of Object.values(CATALOGO_ILHAS_DETALHADAS)) {
      const def = new IslandDefinition(dadosBrutos, this.sizeResolver);
      this.registry.registrar(def);
    }

    for (const entradaMundo of mundoJson.ilhas || []) {
      if (!this.registry.possui(entradaMundo.id)) {
        const def = this.construirDefinicaoPorResumoMundo(entradaMundo);
        this.registry.registrar(def);
      }
    }
    return this.registry.listarTodas();
  }

  carregarDeDados(dadosBrutos) {
    const def = new IslandDefinition(dadosBrutos, this.sizeResolver);
    this.registry.registrar(def);
    this.bus?.emit(EVENTOS_ILHA.ILHA_CARREGADA, { ilhaId: def.id });
    return def;
  }

  construirDefinicaoPorResumoMundo(entrada) {
    const cat = this.sizeResolver.inferirCategoriaPorNivel(entrada.nivel_recomendado || 1);
    const nivelChefe = this.sizeResolver.resolverNivelChefe(cat.id, null, 0.4);
    const regiaoPrincipalId = `reg_${entrada.id}_central`;
    const regiaoPortoId = `reg_${entrada.id}_porto`;
    const miniChefeId = `mb_${entrada.id}_guardiao`;
    const larg = cat.larguraMapa || 120;
    const alt = cat.alturaMapa || 120;
    const cx = Math.floor(larg / 2);
    const cy = Math.floor(alt / 2);
    const raio = Math.floor(Math.min(larg, alt) * 0.24);

    return new IslandDefinition(
      {
        id: entrada.id,
        nome: entrada.nome,
        mar: entrada.mar,
        bioma: entrada.bioma || 'tropical',
        categoriaTamanho: cat.id,
        faccaoDominante: 'pirata',
        nivelChefe,
        areaConfrontoFinal: {
          regiaoId: regiaoPrincipalId,
          poiId: 'poi_base_marinha_padrao',
          coordenadas: { x: cx, y: Math.max(10, cy - raio) }
        },
        regioes: [
          {
            id: regiaoPortoId,
            nome: `Porto de ${entrada.nome}`,
            tipo: 'porto',
            areaTiles: { xMin: cx - 14, yMin: cy + 8, xMax: cx + 14, yMax: cy + raio + 10 },
            faccaoControladora: 'pirata',
            miniChefeId
          },
          {
            id: regiaoPrincipalId,
            nome: `Domínio Central de ${entrada.nome}`,
            tipo: 'vila',
            areaTiles: { xMin: cx - raio, yMin: cy - raio, xMax: cx + raio, yMax: cy + 7 },
            faccaoControladora: 'pirata',
            miniChefeId: null
          }
        ],
        miniChefes: [
          {
            id: miniChefeId,
            nome: `Comandante Local de ${entrada.nome}`,
            titulo: 'Líder de Setor',
            regiaoId: regiaoPortoId,
            faccao: 'pirata',
            nivel: Math.max(1, nivelChefe - 2),
            relacaoChefe: 'subordinado_leal',
            atributos: { forca: 13, destreza: 12, constituicao: 13, inteligencia: 10, sabedoria: 10, carisma: 11 },
            hpMax: 24 + nivelChefe * 2,
            defesa: 11 + Math.floor(nivelChefe / 5),
            movimento: 5,
            danoBase: 6 + Math.floor(nivelChefe / 3),
            suporteAoChefe: {
              tipo: 'aumento_atributos',
              descricao: 'Reforça a guarda do chefe principal.',
              bonusAtributos: { hpMax: 10, danoBase: 2 }
            },
            recompensas: { xp: 60 * Math.max(1, Math.floor(nivelChefe / 4)), berries: 1000 * Math.max(1, Math.floor(nivelChefe / 4)), fama: 15 }
          }
        ],
        chefePrincipal: {
          id: `boss_${entrada.id}`,
          nome: `Soberano de ${entrada.nome}`,
          titulo: 'Líder da Ilha',
          faccao: 'pirata',
          nivel: nivelChefe,
          areaDominio: regiaoPrincipalId,
          atributos: { forca: 15, destreza: 13, constituicao: 15, inteligencia: 11, sabedoria: 11, carisma: 13 },
          hpMax: 40 + nivelChefe * 4,
          defesa: 12 + Math.floor(nivelChefe / 4),
          movimento: 5,
          danoBase: 8 + Math.floor(nivelChefe / 2),
          recompensas: cat.recompensasBase
        }
      },
      this.sizeResolver
    );
  }
}
