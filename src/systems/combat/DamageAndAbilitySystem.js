import { TERRENOS_COMBATE } from './CombatBoard.js';
import { HakiManager } from '../haki/HakiManager.js';
import { UniversalFeaturesService } from './UniversalFeaturesService.js';
import { FeatManager } from '../progression/FeatManager.js';
import { SubclassManager } from '../progression/SubclassManager.js';
import { BackgroundAndDreamService } from '../character/BackgroundAndDreamService.js';
import { SeastoneSystem } from '../equipment/SeastoneSystem.js';
import { DialSystem } from '../equipment/DialSystem.js';
import { MedicalLogSystem } from '../medical/MedicalLogSystem.js';

/**
 * Encapsula cálculo de dano básico, execução de Akuma no Mi (Logia, Paramecia, Zoan),
 * Haki (Observação, Armamento e Rei) com mecânicas distintas, habilidades,
 * Pontos de Sonho (Universal Features) e status.
 */
export class DamageAndAbilitySystem {
  constructor(board, knockbackSystem, hakiManager = null, universalFeatures = null) {
    this.board = board;
    this.knockbackSystem = knockbackSystem;
    this.hakiManager = hakiManager || new HakiManager();
    this.universalFeatures = universalFeatures || new UniversalFeaturesService();
    this.featManager = new FeatManager();
    this.subclassManager = new SubclassManager();
    this.identityService = new BackgroundAndDreamService();
    this.seastoneSystem = new SeastoneSystem();
    this.dialSystem = new DialSystem();
    this.medicalLogSystem = new MedicalLogSystem();
  }

  calcularBonusContextualAlvo(atacante, alvo) {
    const idMods = this.identityService.obterModificadoresIdentidade(atacante);
    let extra = 0;
    if (alvo?.papelChefe && idMods.bonusDanoChefe) {
      extra += idMods.bonusDanoChefe;
    }
    if (alvo?.faccao === 'marinheiro' && idMods.bonusDanoMarinha) {
      extra += idMods.bonusDanoMarinha;
    }
    return extra;
  }

  obterModsHaki(unidade) {
    return this.hakiManager.calcularModificadoresCombate(unidade);
  }

  alvoEhLogiaIntangivel(atacante, alvo, habilidade = null) {
    const alvoEhLogia =
      alvo?.usuarioAkuma &&
      (alvo?.akumaNoMi?.categoria === 'Logia' || alvo?.categoriaFruta === 'Logia');
    if (!alvoEhLogia) return false;

    const modsAtacante = this.obterModsHaki(atacante);
    const armamentoAtivo = Boolean(atacante?.status?.armamentoAtivo);
    const habAnulaLogia = Boolean(
      habilidade?.interacaoAkumaNoMi?.anulaLogia ||
        habilidade?.id?.startsWith('buso_') ||
        habilidade?.id === 'haki_armamento'
    );

    const armaKairoseki = !habilidade && this.seastoneSystem.armaPossuiKairoseki(atacante);
    const habKairoseki = Boolean(habilidade?.kairoseki);
    return !(
      armamentoAtivo ||
      armaKairoseki ||
      habKairoseki ||
      (modsAtacante.possuiArmamento && (habAnulaLogia || !habilidade))
    );
  }

  calcularDanoAtaqueBasico(atacante, rng = Math.random, alvo = null) {
    const modForca = Math.floor(((atacante.atributos?.forca || 12) - 10) / 2);
    const bonusArma = atacante.equipamentos?.arma?.bonus?.dano || 0;
    const modsHaki = this.obterModsHaki(atacante);
    const bonusArmamento = atacante.status?.armamentoAtivo
      ? Math.max(6, modsHaki.bonusDanoFisico || 6)
      : Math.floor((modsHaki.bonusDanoFisico || 0) / 2);
    const featMods = this.featManager.obterModificadoresCombate(atacante);
    const subMods = this.subclassManager.obterModificadoresCombate(atacante);
    const idMods = this.identityService.obterModificadoresIdentidade(atacante);
    const bonusBuildFisico =
      (featMods.bonusDanoFisico || 0) +
      (subMods.bonusDanoFisico || 0) +
      (idMods.bonusDanoFisico || 0) +
      (atacante.sulongAtivo ? Math.max(3, atacante.nivel || 3) : 0) +
      this.calcularBonusContextualAlvo(atacante, alvo);

    const arma = atacante.equipamentos?.arma || null;
    const ignoraDefArma = (arma?.ignoraDefesa || 0) + (arma?.laminaNegra ? 2 : 0);
    const compatKairoseki = this.seastoneSystem.verificarCompatibilidadePortador(atacante, arma);
    const penalidadeKairosekiPortador = compatKairoseki.penalidade ? -2 : 0;
    const medModsAtacante = this.medicalLogSystem.obterModificadoresCombate(atacante);
    const medModsAlvo = this.medicalLogSystem.obterModificadoresCombate(alvo);

    const defesaEfetiva = Math.max(
      8,
      (alvo?.defesa || 10) + (medModsAlvo.defesa || 0) - (subMods.ignoraDefesa || 0) - ignoraDefArma
    );
    const reducaoDefesaAlvo = alvo ? Math.max(0, Math.floor((defesaEfetiva - 10) / 3)) : 0;
    return Math.max(
      3,
      Math.floor(rng() * 6) +
        4 +
        modForca +
        bonusArma +
        bonusArmamento +
        bonusBuildFisico +
        penalidadeKairosekiPortador +
        (medModsAtacante.danoFisico || 0) -
        reducaoDefesaAlvo
    );
  }

  executarAtaqueBasico(atacante, alvo, rng = Math.random) {
    const logs = [];
    atacante.acaoDisponivel = false;

    if (this.alvoEhLogiaIntangivel(atacante, alvo, null)) {
      if (atacante.pontoSonhoAtivo) atacante.pontoSonhoAtivo = false;
      logs.push(
        `💨 O golpe atravessou o corpo elemental de ${alvo.nome} (Logia)! Use Haki do Armamento para atingi-lo.`
      );
      return {
        sucesso: true,
        dano: 0,
        bloqueadoPorLogia: true,
        alvosImpactados: [{ alvo, dano: 0, bloqueadoPorLogia: true }],
        vfx: {
          tipo: 'projetil',
          origem: { x: atacante.x, y: atacante.y },
          destino: { x: alvo.x, y: alvo.y },
          cores: ['#94a3b8', '#e2e8f0']
        },
        logs
      };
    }

    const sonho = this.universalFeatures.consumirPontoSonhoEmRolagem(atacante, rng);
    if (sonho.aplicado && sonho.log) {
      logs.push(sonho.log);
    }

    const efeitoKairoseki = this.seastoneSystem.aplicarContatoKairoseki(atacante, alvo, rng);
    const dano =
      this.calcularDanoAtaqueBasico(atacante, rng, alvo) +
      (sonho.bonus || 0) +
      (efeitoKairoseki.bonusDano || 0);
    alvo.hpAtual = Math.max(0, alvo.hpAtual - dano);

    const modsHaki = this.obterModsHaki(atacante);
    const armaKairoseki = this.seastoneSystem.armaPossuiKairoseki(atacante);
    if (alvo.usuarioAkuma && alvo.akumaNoMi?.categoria === 'Logia') {
      if (armaKairoseki) {
        logs.push(`⛓️ A arma de Kairoseki anulou a intangibilidade Logia de ${alvo.nome}!`);
      } else if (modsHaki.possuiArmamento) {
        logs.push(`🖤 Haki do Armamento rompeu a intangibilidade Logia de ${alvo.nome}!`);
      }
    }
    if (efeitoKairoseki.aplicado && efeitoKairoseki.logs.length) {
      logs.push(...efeitoKairoseki.logs);
    }
    logs.push(`${atacante.nome} golpeou ${alvo.nome} causando ${dano} de dano!`);
    if (alvo.hpAtual === 0) {
      logs.push(`☠️ ${alvo.nome} foi derrotado!`);
    }

    return {
      sucesso: true,
      dano,
      pontoSonhoUsado: sonho.aplicado ? sonho : null,
      alvosImpactados: [{ alvo, dano, bloqueadoPorLogia: false }],
      vfx: {
        tipo: 'projetil',
        origem: { x: atacante.x, y: atacante.y },
        destino: { x: alvo.x, y: alvo.y },
        cores: sonho.aplicado
          ? ['#facc15', '#fef08a', '#ffffff']
          : atacante.status?.armamentoAtivo
          ? ['#1e1b4b', '#ec4899', '#000000']
          : ['#f8fafc', '#94a3b8']
      },
      logs
    };
  }

  executarPoder(usuario, poder, alvoX, alvoY, unidades, obterUnidadeEm, rng = Math.random) {
    const ehFruta =
      poder?.origem === 'akuma_no_mi' ||
      Boolean(poder?.categoria && ['Logia', 'Paramecia', 'Zoan'].includes(poder.categoria));
    if (ehFruta && this.seastoneSystem.estaSuprimidoPorKairoseki(usuario)) {
      return {
        sucesso: false,
        bloqueadoPorKairoseki: true,
        logs: [`⛓️ ${usuario.nome} está suprimido por Kairoseki e não pode usar ${poder.nome}!`]
      };
    }

    const custoBase = poder.custo_energia || poder.cost || 10;
    const multEnDoenca = this.medicalLogSystem.obterModificadoresCombate(usuario).multiplicadorCustoEnergia || 1;
    const custo = Math.round(custoBase * multEnDoenca);
    if (usuario.energiaAtual < custo) {
      return {
        sucesso: false,
        logs: [`Energia insuficiente para ${poder.nome} (requer ${custo}).`]
      };
    }

    usuario.energiaAtual -= custo;
    usuario.acaoDisponivel = false;
    const logs = [];
    const modsHaki = this.obterModsHaki(usuario);

    const efeitoVisual = poder.efeito_visual || 'particulas_area';
    const cores = poder.paleta_cores || ['#f59e0b', '#ef4444', '#ffffff'];

    // 1. Transformações Zoan e Haki da Observação (esquiva e previsão)
    if (efeitoVisual === 'transformacao') {
      if (poder.categoria === 'Zoan') {
        usuario.modoZoan = !usuario.modoZoan;
        usuario.movimentoRestante += 2;
        if (poder.id === 'tori_tori_fenix') {
          usuario.hpAtual = Math.min(usuario.hpMax, usuario.hpAtual + 15);
          logs.push(`🔥 Chamas azuis da Fênix regeneram +15 HP de ${usuario.nome}!`);
        }
        if (poder.id === 'ryu_ryu_alossauro') {
          usuario.hpMax += 15;
          usuario.hpAtual += 15;
          logs.push(`🦖 Forma Ancestral do Alossauro concede +15 HP máximo a ${usuario.nome}!`);
        }
      } else if (poder.id === 'haki_observacao' || poder.id?.startsWith('kenbun_')) {
        const cargas =
          poder.id === 'kenbun_visao_futura'
            ? 2
            : Math.max(1, modsHaki.cargasEsquivaAtiva || 1);
        usuario.status.esquivaGarantida = true;
        usuario.status.cargasEsquiva = cargas;
        usuario.status.bonusPrecisaoObservacao = modsHaki.bonusPrecisao || 1;
        logs.push(
          `👁️ ${usuario.nome} ativou ${poder.nome}! Antecipação de ataques (${cargas} esquiva(s) garantida(s) e +${usuario.status.bonusPrecisaoObservacao} Precisão).`
        );
      }
    }

    // 2. Alteração de Terreno (Hie Hie, Ope Ope, Moku Moku)
    if (efeitoVisual === 'terreno') {
      const novoTerreno =
        poder.id === 'hie_hie'
          ? TERRENOS_COMBATE.GELO
          : poder.id === 'ope_ope'
          ? TERRENOS_COMBATE.SALA_OPE
          : TERRENOS_COMBATE.FUMACA;

      this.board.alterarTerrenoArea(alvoX, alvoY, 1, novoTerreno);
      logs.push(`❄️ O terreno ao redor de (${alvoX}, ${alvoY}) foi alterado por ${poder.nome}!`);
    }

    // 3. Haki do Armamento (revestimento, defesa, dano e combate contra Logia)
    if (poder.id === 'haki_armamento' || poder.id?.startsWith('buso_')) {
      usuario.status.armamentoAtivo = true;
      const bonusDef = Math.max(2, modsHaki.bonusDefesa || 2);
      usuario.defesa += bonusDef;
      logs.push(
        `🖤 ${poder.nome} ativado! (+${bonusDef} Defesa, +${modsHaki.bonusDanoFisico || 6} Dano e capacidade de atingir usuários de Logia)`
      );
    }

    // 4. Haki do Rei (pressão sobre fracos, intimidação e choque supremo)
    const ehHakiRei = poder.id === 'haki_rei' || poder.id?.startsWith('haoshoku_');
    if (ehHakiRei) {
      logs.push(`👑 Onda de ${poder.nome} liberada por ${usuario.nome}!`);
    }

    const alvosAfetados = this.board.obterAlvosNaArea(
      usuario,
      alvoX,
      alvoY,
      poder.padrao_area || 'alvo_unico',
      unidades
    );
    const danoBase = poder.dano_base ?? 14;
    const empurrao = poder.empurrao || 0;

    let sonho = { aplicado: false, bonus: 0 };
    if (danoBase > 0 && alvosAfetados.length > 0 && usuario.pontoSonhoAtivo) {
      sonho = this.universalFeatures.consumirPontoSonhoEmRolagem(usuario, rng);
      if (sonho.aplicado && sonho.log) logs.push(sonho.log);
    }

    if (alvosAfetados.length === 0 && danoBase > 0 && (poder.alcance ?? 1) > 0) {
      logs.push(`${usuario.nome} usou ${poder.nome}, mas nenhum inimigo estava na área!`);
    }

    const alvosImpactados = [];

    for (const inimigo of alvosAfetados) {
      if (ehHakiRei) {
        const nivelUsuario = usuario.nivel || 5;
        const nivelInimigo = inimigo.nivel || 1;
        const ehFraco =
          nivelInimigo <= nivelUsuario - 2 ||
          inimigo.hpAtual <= Math.ceil((inimigo.hpMax || 20) * (modsHaki.fatorNocauteFracos || 0.45));

        if (ehFraco && poder.id !== 'haoshoku_choque_supremo') {
          inimigo.hpAtual = 0;
          inimigo.status.nocauteadoPorRei = true;
          logs.push(`👑 ${inimigo.nome} não resistiu à pressão do Haki do Rei e desmaiou instantaneamente!`);
          continue;
        }

        // Inimigos fortes sofrem intimidação (redução de dano) e atordoamento + dano de choque
        const redIntimidacao = Math.max(1, modsHaki.reducaoAtributosIntimidacao || 1);
        inimigo.danoBase = Math.max(2, (inimigo.danoBase || 5) - redIntimidacao);
        inimigo.status.intimidado = true;
        inimigo.status.atordoado = true;
        logs.push(
          `⚡ ${inimigo.nome} foi intimidado (-${redIntimidacao} Dano) e atordoado pela vontade do Conquistador!`
        );
      }

      if (danoBase > 0) {
        if (this.alvoEhLogiaIntangivel(usuario, inimigo, poder)) {
          logs.push(`💨 ${poder.nome} atravessou o corpo Logia de ${inimigo.nome} sem causar dano!`);
          alvosImpactados.push({ alvo: inimigo, dano: 0, bloqueadoPorLogia: true });
          continue;
        }

        const interacaoFruta = this.hakiManager.abilityResolver.resolverInteracaoComFruta(
          poder,
          usuario,
          inimigo
        );
        const bonusArmamento =
          poder.id === 'haki_armamento' || poder.id?.startsWith('buso_')
            ? modsHaki.bonusDanoFisico || 0
            : 0;
        const featMods = this.featManager.obterModificadoresCombate(usuario);
        const subMods = this.subclassManager.obterModificadoresCombate(usuario);
        const idMods = this.identityService.obterModificadoresIdentidade(usuario);
        const ehPoderHaki = poder.origem === 'haki' || poder.id?.startsWith('haki_') || poder.id?.startsWith('buso_') || poder.id?.startsWith('haoshoku_');
        const ehPoderFruta = poder.origem === 'akuma_no_mi' || Boolean(poder.categoria && ['Logia', 'Paramecia', 'Zoan'].includes(poder.categoria));
        const bonusBuildPoder =
          (featMods.bonusDanoPoder || 0) +
          (subMods.bonusDanoPoder || 0) +
          (idMods.bonusDanoPoder || 0) +
          (ehPoderHaki ? idMods.bonusDanoHaki || 0 : 0) +
          (ehPoderFruta ? idMods.bonusDanoFruta || 0 : 0) +
          (usuario.sulongAtivo ? Math.max(3, usuario.nivel || 3) : 0) +
          this.calcularBonusContextualAlvo(usuario, inimigo);

        let danoTotal =
          danoBase + bonusArmamento + (interacaoFruta.bonusSinergia || 0) + (sonho.bonus || 0) + bonusBuildPoder;
        if (ehPoderFruta) {
          const defKair = this.seastoneSystem.reduzirDanoPoderAkumaPorDefesaKairoseki(inimigo, danoTotal);
          if (defKair.reduzido > 0) {
            danoTotal = defKair.danoFinal;
            logs.push(`🛡️ O Broquel de Kairoseki de ${inimigo.nome} absorveu ${defKair.reduzido} de dano da Akuma no Mi!`);
          }
        }

        inimigo.hpAtual = Math.max(0, inimigo.hpAtual - danoTotal);
        alvosImpactados.push({ alvo: inimigo, dano: danoTotal, bloqueadoPorLogia: false });
        logs.push(`💥 ${poder.nome} atingiu ${inimigo.nome} causando ${danoTotal} de dano!`);
        if (inimigo.hpAtual === 0) {
          logs.push(`☠️ ${inimigo.nome} foi derrotado!`);
        }
      }

      if (empurrao > 0 && inimigo.hpAtual > 0) {
        const eventosEmpurrao = this.knockbackSystem.aplicarEmpurrao(
          usuario,
          inimigo,
          empurrao,
          obterUnidadeEm
        );
        eventosEmpurrao.forEach((ev) => {
          if (ev.mensagem) logs.push(ev.mensagem);
        });
      }
    }

    return {
      sucesso: true,
      pontoSonhoUsado: sonho.aplicado ? sonho : null,
      alvosImpactados,
      vfx: {
        tipo: efeitoVisual,
        origem: { x: usuario.x, y: usuario.y },
        destino: { x: alvoX, y: alvoY },
        cores
      },
      logs
    };
  }
}
