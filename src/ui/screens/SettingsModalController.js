/**
 * Controla o modal de Configurações de Áudio, Vídeo, Escala,
 * Qualidade Gráfica e Controles no navegador e no aplicativo Desktop.
 */
export class SettingsModalController {
  constructor(app) {
    this.app = app;
  }

  iniciar() {
    document.getElementById('btn-abrir-configuracoes')?.addEventListener('click', () => this.abrir());
    document.getElementById('btn-fechar-configuracoes')?.addEventListener('click', () => this.fechar());
    document.getElementById('btn-salvar-configuracoes')?.addEventListener('click', () => this.salvar());
  }

  abrir() {
    const cfg = this.app.settingsService?.obter();
    if (!cfg) return;

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = String(val);
    };
    const setCheck = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.checked = Boolean(val);
    };

    setVal('cfg-volume-geral', cfg.volumeGeral);
    setVal('cfg-escala-zoom', cfg.escalaZoom);
    setVal('cfg-qualidade-grafica', cfg.qualidadeGrafica);
    setVal('cfg-controles', cfg.esquemaControles);
    setCheck('cfg-tela-cheia', cfg.telaCheia);

    document.getElementById('modal-configuracoes')?.classList.remove('oculto');
  }

  fechar() {
    document.getElementById('modal-configuracoes')?.classList.add('oculto');
  }

  salvar() {
    if (!this.app.settingsService) return;
    this.app.settingsService.atualizar({
      volumeGeral: Number(document.getElementById('cfg-volume-geral')?.value ?? 80),
      escalaZoom: Number(document.getElementById('cfg-escala-zoom')?.value ?? 1.5),
      qualidadeGrafica: document.getElementById('cfg-qualidade-grafica')?.value || 'alta',
      esquemaControles: document.getElementById('cfg-controles')?.value || 'wasd_setas',
      telaCheia: Boolean(document.getElementById('cfg-tela-cheia')?.checked)
    });
    this.fechar();
  }
}
