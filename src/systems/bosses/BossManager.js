import { BossRegistry } from './BossRegistry.js';
import { BossStateManager } from './BossStateManager.js';
import { BossDifficultyResolver } from './BossDifficultyResolver.js';
import { BossSupportResolver } from './BossSupportResolver.js';
import { BossRewardResolver } from './BossRewardResolver.js';
import { BossFactory } from './BossFactory.js';

/**
 * Orquestra a hierarquia de chefes (mini chefes regionais + chefe principal da ilha),
 * calcula influência dos mini chefes restantes e processa derrotas e conquistas.
 */
export class BossManager {
  constructor(opcoes) {
    this.islandRegistry = opcoes.islandRegistry;
    this.islandStateManager = opcoes.islandStateManager;
    this.territoryManager = opcoes.territoryManager;
    this.sizeResolver = opcoes.sizeResolver;
    this.bus = opcoes.bus || null;

    this.registry = new BossRegistry();
    this.stateManager = new BossStateManager();
    this.difficultyResolver = new BossDifficultyResolver(this.sizeResolver);
    this.supportResolver = new BossSupportResolver();
    this.rewardResolver = new BossRewardResolver(this.sizeResolver);
    this.factory = new BossFactory(this.difficultyResolver, this.supportResolver);
  }

  sincronizarCatalogoIlhas() {
    for (const ilha of this.islandRegistry.listarTodas()) {
      this.registry.registrarIlha(ilha);
      this.islandStateManager.obterOuInicializar(ilha);
      this.territoryManager.registrarRegioesDaIlha(ilha);
    }
  }

  prepararEncontroMiniChefe(ilhaId, miniChefeId) {
    const ilha = this.islandRegistry.obter(ilhaId);
    const mc = this.registry.obterMiniChefePorId(miniChefeId);
    if (!ilha || !mc) return null;
    if (this.stateManager.ehMiniChefeDerrotado(miniChefeId)) return null;

    const unidade = this.factory.criarCombatenteMiniChefe(mc, ilha);
    return {
      tipoEncontro: 'mini_chefe',
      ilhaId,
      miniChefeId,
      regiaoId: mc.regiaoId,
      unidadesInimigas: [unidade],
      reacoesEspeciais: structuredClone(unidade.reacoesEspeciaisChefe || null)
    };
  }

  prepararEncontroChefePrincipal(ilhaId) {
    const ilha = this.islandRegistry.obter(ilhaId);
    if (!ilha) return null;

    const miniChefes = this.registry.obterMiniChefesPorIlha(ilhaId);
    const encontro = this.factory.criarEncontroChefePrincipal(
      ilha,
      miniChefes,
      this.stateManager
    );
    const comandante = encontro.unidades[0];

    return {
      tipoEncontro: 'chefe_principal',
      ilhaId,
      chefeId: ilha.chefePrincipal.id,
      unidadesInimigas: encontro.unidades,
      suportesAtivos: encontro.suportesAtivos,
      reacoesEspeciais: structuredClone(comandante?.reacoesEspeciaisChefe || null)
    };
  }

  registrarDerrotaMiniChefe(ilhaId, miniChefeId, faccaoConquistadora = 'pirata') {
    const ilha = this.islandRegistry.obter(ilhaId);
    const mc = this.registry.obterMiniChefePorId(miniChefeId);
    if (!ilha || !mc) return null;

    this.stateManager.marcarMiniChefeDerrotado(miniChefeId);
    this.islandStateManager.registrarMiniChefeDerrotado(ilha, miniChefeId);
    if (mc.regiaoId) {
      this.territoryManager.marcarRegiaoLibertada(mc.regiaoId, faccaoConquistadora);
    }

    const recompensas = this.rewardResolver.calcularRecompensaMiniChefe(mc, ilha);
    return { miniChefe: mc, recompensas };
  }

  registrarDerrotaChefePrincipal(ilhaId, faccaoConquistadora = 'pirata') {
    const ilha = this.islandRegistry.obter(ilhaId);
    if (!ilha) return null;

    this.stateManager.marcarChefePrincipalDerrotado(ilha.chefePrincipal.id);
    const { alteradas, reacoesNpcs } = this.territoryManager.transferirControleIlha(
      ilha,
      faccaoConquistadora
    );
    const estadoIlha = this.islandStateManager.conquistarIlha(
      ilha,
      faccaoConquistadora,
      reacoesNpcs
    );
    const recompensas = this.rewardResolver.calcularRecompensaConquistaIlha(ilha);

    return {
      ilha,
      estadoIlha,
      regioesAlteradas: alteradas,
      reacoesNpcs,
      recompensas
    };
  }

  serializar() {
    return this.stateManager.serializar();
  }

  restaurar(dadosSalvos) {
    this.stateManager.restaurar(dadosSalvos);
  }
}
