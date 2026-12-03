/**
 * Valida compatibilidade de vestuário, acessórios e equipamentos visuais considerando:
 * - Raça (`racasCompativeis`, `categoriasRoupasCompatíveis`, `categoriasModularesCompativeis`)
 * - Anatomia e requisitos especiais (ex.: cauda sereiana ativa, asas celestiais, mãos livres)
 * - Rig e formato corporal (`rigsCompativeis`, `formatosCorpoCompativeis`)
 * - Conflitos diretos (`incompativelCom` bidirecional, ex.: chapéu × cabelo)
 * - Colisão de sockets físicos (`socketsOcupados`, ex.: duas peças no mesmo slot/mão)
 * - Cores permitidas.
 *
 * Sempre retorna diagnósticos claros sem descartar itens silenciosamente.
 */
export class ClothingCompatibility {
  constructor(registry) {
    this.registry = registry;
  }

  ehCompativelComRaca(peca, racaId, definicaoRacial = null) {
    if (!peca) return false;
    const categoriasPermitidas =
      definicaoRacial?.categoriasModularesCompativeis ||
      definicaoRacial?.categoriasRoupasCompatíveis;

    if (
      Array.isArray(categoriasPermitidas) &&
      !categoriasPermitidas.includes(peca.categoria)
    ) {
      return false;
    }
    const listaRacas = peca.racasCompativeis || ['*'];
    return listaRacas.includes('*') || listaRacas.includes(racaId);
  }

  obterTagsAnatomicasAtivas(definicaoRacial = null, contextoAnatomico = {}) {
    const tags = new Set();
    const anat = definicaoRacial?.anatomia || {};
    const caudaAtiva =
      contextoAnatomico.caudaAtiva !== undefined
        ? Boolean(contextoAnatomico.caudaAtiva)
        : Boolean(anat.caudaAtivaPorPadrao);

    if (definicaoRacial?.id === 'sereiano' && caudaAtiva) {
      tags.add('cauda_sereiana_ativa');
    }
    if (anat.possuiAsas) {
      tags.add('asas_abertas');
    }
    if (anat.possuiNadadeiras && definicaoRacial?.id === 'homem_peixe') {
      tags.add('barbatana_dorsal_grande');
    }
    return tags;
  }

  verificarRequisitosAnatomicos(peca, definicaoRacial = null, contexto = {}) {
    const anat = definicaoRacial?.anatomia || {};
    const tagsAtivas = this.obterTagsAnatomicasAtivas(definicaoRacial, contexto);

    // 1. Anatomias incompatíveis declaradas na peça (ex.: calça convencional com cauda sereiana ativa)
    for (const tagBlq of peca.anatomiasIncompativeis || []) {
      if (tagsAtivas.has(tagBlq)) {
        return {
          valido: false,
          codigoIncompatibilidade: 'ANATOMIA_INCOMPATIVEL',
          motivo: `A peça "${peca.nome}" não é compatível com a anatomia ativa "${tagBlq}".`
        };
      }
    }

    // 2. Tags bloqueadas pela própria raça (ex.: costas rígidas fechadas em raça alada)
    const tagsBloqueadasRaca = definicaoRacial?.restricoesAnatomicas?.tagsBloqueadas || [];
    for (const tagPeca of peca.tags || []) {
      if (tagsBloqueadasRaca.includes(tagPeca)) {
        return {
          valido: false,
          codigoIncompatibilidade: 'RESTRICAO_ANATOMICA_RACA',
          motivo: `A peça "${peca.nome}" viola a restrição anatômica "${tagPeca}" da raça ${definicaoRacial?.nome || definicaoRacial?.id}.`
        };
      }
    }

    // 3. Requisitos anatômicos positivos (ex.: possuiNadadeiras, maos_livres, duas_maos_livres)
    const maosLivres = contexto.maosLivres ?? anat.maosLivresBase ?? 2;
    for (const req of peca.requisitosAnatomicos || []) {
      if (req === 'maos_livres' && maosLivres < 1) {
        return {
          valido: false,
          codigoIncompatibilidade: 'REQUISITO_MAO_LIVRE',
          motivo: `A peça "${peca.nome}" exige pelo menos 1 mão livre.`
        };
      }
      if (req === 'duas_maos_livres' && maosLivres < 2) {
        return {
          valido: false,
          codigoIncompatibilidade: 'REQUISITO_DUAS_MAOS',
          motivo: `A peça "${peca.nome}" exige 2 mãos livres.`
        };
      }
      if (req in anat && !anat[req]) {
        return {
          valido: false,
          codigoIncompatibilidade: 'REQUISITO_ANATOMICO_NAO_ATENDIDO',
          motivo: `A peça "${peca.nome}" exige a característica anatômica "${req}".`
        };
      }
    }

    // 4. Rig compatível
    const rigId = contexto.rigId || definicaoRacial?.rigId;
    if (rigId && Array.isArray(peca.rigsCompativeis) && !peca.rigsCompativeis.includes('*')) {
      if (!peca.rigsCompativeis.includes(rigId)) {
        return {
          valido: false,
          codigoIncompatibilidade: 'RIG_INCOMPATIVEL',
          motivo: `A peça "${peca.nome}" não é compatível com o rig "${rigId}".`
        };
      }
    }

    // 5. Formato corporal compatível
    const formatoCorpo = contexto.formatoCorpo || definicaoRacial?.formatoCorpo;
    if (
      formatoCorpo &&
      Array.isArray(peca.formatosCorpoCompativeis) &&
      !peca.formatosCorpoCompativeis.includes('*')
    ) {
      if (!peca.formatosCorpoCompativeis.includes(formatoCorpo)) {
        return {
          valido: false,
          codigoIncompatibilidade: 'FORMATO_CORPO_INCOMPATIVEL',
          motivo: `A peça "${peca.nome}" não é compatível com o formato corporal "${formatoCorpo}".`
        };
      }
    }

    return { valido: true, motivo: null, codigoIncompatibilidade: null };
  }

  listarPecasCompativeis(
    categoria,
    racaId,
    definicaoRacial = null,
    idsSelecionados = [],
    contexto = {}
  ) {
    return this.registry
      .listarPorCategoria(categoria)
      .filter((p) => this.ehCompativelComRaca(p, racaId, definicaoRacial))
      .filter((p) => this.verificarRequisitosAnatomicos(p, definicaoRacial, contexto).valido)
      .filter((p) => !(p.incompativelCom || []).some((inc) => idsSelecionados.includes(inc)));
  }

  validarSelecaoPeca(
    pecaId,
    corHex,
    racaId,
    definicaoRacial = null,
    idsSelecionados = [],
    contexto = {}
  ) {
    const peca = this.registry.obter(pecaId);
    if (!peca) {
      return {
        valido: false,
        codigoIncompatibilidade: 'PECA_DESCONHECIDA',
        motivo: `Peça de vestuário desconhecida: "${pecaId}".`
      };
    }
    if (!this.ehCompativelComRaca(peca, racaId, definicaoRacial)) {
      return {
        valido: false,
        codigoIncompatibilidade: 'RACA_INCOMPATIVEL',
        motivo: `A peça "${peca.nome}" não é compatível com a raça ${racaId}.`
      };
    }

    const checkAnat = this.verificarRequisitosAnatomicos(peca, definicaoRacial, contexto);
    if (!checkAnat.valido) {
      return checkAnat;
    }

    // Conflito explícito (direto ou reverso)
    const conflitoDireto = (peca.incompativelCom || []).find((inc) => idsSelecionados.includes(inc));
    if (conflitoDireto) {
      return {
        valido: false,
        codigoIncompatibilidade: 'CONFLITO_ENTRE_PECAS',
        motivo: `A peça "${peca.nome}" conflita com "${conflitoDireto}".`
      };
    }

    for (const outroId of idsSelecionados) {
      const outraPeca = this.registry.obter(outroId);
      if (outraPeca && (outraPeca.incompativelCom || []).includes(peca.id)) {
        return {
          valido: false,
          codigoIncompatibilidade: 'CONFLITO_ENTRE_PECAS',
          motivo: `A peça "${peca.nome}" conflita com "${outraPeca.nome}".`
        };
      }
    }

    // Colisão de sockets físicos já ocupados
    if (contexto.socketsJaOcupados instanceof Map) {
      for (const socket of peca.socketsOcupados || []) {
        if (contexto.socketsJaOcupados.has(socket)) {
          const ocupante = contexto.socketsJaOcupados.get(socket);
          if (ocupante !== peca.id) {
            return {
              valido: false,
              codigoIncompatibilidade: 'SOCKET_OCUPADO',
              motivo: `A peça "${peca.nome}" conflita no socket "${socket}" já ocupado por "${ocupante}".`
            };
          }
        }
      }
    }

    if (corHex && Array.isArray(peca.coresPermitidas) && peca.coresPermitidas.length > 0) {
      const normalizada = corHex.toLowerCase();
      const permitidas = peca.coresPermitidas.map((c) => c.toLowerCase());
      if (!permitidas.includes(normalizada)) {
        return {
          valido: false,
          codigoIncompatibilidade: 'COR_NAO_PERMITIDA',
          motivo: `Cor "${corHex}" não permitida para "${peca.nome}".`
        };
      }
    }

    return { valido: true, peca, codigoIncompatibilidade: null };
  }
}
