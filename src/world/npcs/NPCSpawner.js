/**
 * Instancia NPCs elegíveis na ilha considerando estado salvo,
 * disponibilidade e domínio territorial.
 */
export class NPCSpawner {
  constructor(registry, stateManager, placementResolver) {
    this.registry = registry;
    this.stateManager = stateManager;
    this.placementResolver = placementResolver;
  }

  obterNpcsAtivosParaIlha(ilhaId, mapaDados, contexto = {}) {
    const candidatos = this.registry.listarPorIlha(ilhaId);
    const ativos = [];

    for (const def of candidatos) {
      if (!this.placementResolver.avaliarDisponibilidade(def, contexto)) {
        continue;
      }
      const st = this.stateManager.obterOuInicializar(def);
      const pos = this.placementResolver.resolverCoordenadaSegura(
        { ...def, x: st.posicao.x, y: st.posicao.y },
        mapaDados
      );

      ativos.push({
        id: def.id,
        nome: def.nome,
        papel: def.ocupacao || 'Morador',
        ocupacao: def.ocupacao || 'Morador',
        faccao: def.faccao || 'neutra',
        regiaoId: def.regiaoId || null,
        x: pos.x,
        y: pos.y,
        direcao: st.posicao.direcao || def.direcao || 'baixo',
        aparencia: structuredClone(def.aparencia || {}),
        missoesAssociadas: structuredClone(def.missoesAssociadas || []),
        dialogo: {
          saudacao: contexto.ilhaConquistada
            ? def.dialogos?.posConquista || def.dialogos?.padrao
            : def.dialogos?.padrao,
          opcoes: []
        }
      });
    }

    return ativos;
  }
}
