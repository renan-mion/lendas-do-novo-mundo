/**
 * Classe base para objetivos de missão reutilizáveis e orientados a dados.
 */
export class BaseQuestObjective {
  constructor(tipo) {
    this.tipo = tipo;
  }

  avaliar(objetivo, contexto = {}, stateManager = null) {
    return Boolean(objetivo?.concluido);
  }
}
