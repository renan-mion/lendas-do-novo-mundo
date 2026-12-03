/**
 * Sistema do Klabautermann (Espírito Guardião do Navio) — One Piece / D&DF Expanded Handbook.
 *
 * Um navio amado, bem reparado e que atravessa tempestades e batalhas desperta o Klabautermann:
 * - Estágio 0 (0-39):  Adormecido
 * - Estágio 1 (40-69): Sussurros no Convés (+3 reparo automático em viagem / +2 turno naval)
 * - Estágio 2 (70-89): Manifestado (+6 reparo viagem + Milagre do Klabautermann 1x/batalha)
 * - Estágio 3 (90-100): Guardião Lendário (+10 reparo viagem + Milagre com 25% Casco + +5 Dano Naval)
 */
export class KlabautermannSystem {
  constructor(bus = null) {
    this.bus = bus;
    this.resetar();
  }

  resetar() {
    this.estado = {
      vinculo: 15,
      reparosRealizados: 0,
      batalhasSobrevividas: 0,
      milhasCompartilhadas: 0,
      milagreUsadoNaBatalhaAtual: false,
      manifestacoesRegistradas: 0,
      nomeNavioVinculado: 'Caravela Alvorada'
    };
  }

  obterEstagio(vinculo = this.estado.vinculo) {
    if (vinculo >= 90) {
      return {
        nivel: 3,
        id: 'guardiao_lendario',
        nome: 'Guardião Lendário',
        autoReparoViagem: 10,
        autoReparoTurnoNaval: 6,
        bonusDanoNaval: 5,
        permiteMilagre: true,
        percentualMilagre: 0.25,
        descricao: 'O espírito do navio vela pela tripulação: auto-reparo intenso, +5 Dano Naval e Milagre (25% Casco).'
      };
    }
    if (vinculo >= 70) {
      return {
        nivel: 2,
        id: 'manifestado',
        nome: 'Manifestado',
        autoReparoViagem: 6,
        autoReparoTurnoNaval: 4,
        bonusDanoNaval: 2,
        permiteMilagre: true,
        percentualMilagre: 0.18,
        descricao: 'O Klabautermann aparece na neblina para remendar tábuas e salvar o navio de afundar 1x por batalha.'
      };
    }
    if (vinculo >= 40) {
      return {
        nivel: 1,
        id: 'sussurros',
        nome: 'Sussurros no Convés',
        autoReparoViagem: 3,
        autoReparoTurnoNaval: 2,
        bonusDanoNaval: 0,
        permiteMilagre: false,
        percentualMilagre: 0,
        descricao: 'Marteladas misteriosas durante a noite mantêm o casco firme (+3 reparo em viagem).'
      };
    }
    return {
      nivel: 0,
      id: 'adormecido',
      nome: 'Adormecido',
      autoReparoViagem: 0,
      autoReparoTurnoNaval: 0,
      bonusDanoNaval: 0,
      permiteMilagre: false,
      percentualMilagre: 0,
      descricao: 'Cuide, repare e navegue com carinho para despertar o espírito do navio.'
    };
  }

  obterEstado() {
    const estagio = this.obterEstagio(this.estado.vinculo);
    return {
      ...structuredClone(this.estado),
      estagio
    };
  }

  alterarVinculo(delta, motivo = null) {
    const antesEstagio = this.obterEstagio(this.estado.vinculo).nivel;
    this.estado.vinculo = Math.max(0, Math.min(100, this.estado.vinculo + delta));
    const depoisEstagio = this.obterEstagio(this.estado.vinculo);

    if (depoisEstagio.nivel > antesEstagio) {
      this.estado.manifestacoesRegistradas += 1;
      this.bus?.emit('klabautermann:estagio_evoluiu', {
        estagio: depoisEstagio,
        vinculo: this.estado.vinculo,
        motivo
      });
    }
    return this.obterEstado();
  }

  cuidarDoNavio(navio, bonusCarpinteiro = 0) {
    if (!navio) return { ok: false, mensagem: 'Nenhum navio ativo.' };
    this.estado.reparosRealizados += 1;
    this.estado.nomeNavioVinculado = navio.nome || this.estado.nomeNavioVinculado;

    const ganhoVinculo = 6 + Math.max(0, bonusCarpinteiro);
    this.alterarVinculo(ganhoVinculo, 'cuidado_manual');

    const estagio = this.obterEstagio();
    const curaCasco = 8 + estagio.autoReparoViagem + bonusCarpinteiro * 2;
    const antesCasco = navio.cascoAtual ?? navio.cascoMax ?? 100;
    const maxCasco = navio.cascoMax ?? 100;
    navio.cascoAtual = Math.min(maxCasco, antesCasco + curaCasco);

    return {
      ok: true,
      ganhoVinculo,
      cascoRestaurado: navio.cascoAtual - antesCasco,
      estagio,
      vinculo: this.estado.vinculo,
      mensagem: `🔨 Você cuidou do casco de ${navio.nome}: +${ganhoVinculo} Vínculo Klabautermann (${estagio.nome}) e +${navio.cascoAtual - antesCasco} Casco!`
    };
  }

  registrarViagem(milhas = 1, navio = null) {
    this.estado.milhasCompartilhadas += milhas;
    if (navio?.nome) this.estado.nomeNavioVinculado = navio.nome;

    if (navio && navio.cascoMax && navio.cascoAtual / navio.cascoMax < 0.2) {
      if (this.estado.milhasCompartilhadas % 4 === 0) {
        this.alterarVinculo(-2, 'negligencia_casco');
      }
      return { reparado: 0, vinculo: this.estado.vinculo };
    }

    if (this.estado.milhasCompartilhadas % 5 === 0) {
      this.alterarVinculo(1, 'viagem_compartilhada');
    }

    const estagio = this.obterEstagio();
    let reparado = 0;
    if (
      navio &&
      estagio.autoReparoViagem > 0 &&
      this.estado.milhasCompartilhadas % 4 === 0 &&
      navio.cascoAtual < navio.cascoMax
    ) {
      const antes = navio.cascoAtual;
      navio.cascoAtual = Math.min(navio.cascoMax, navio.cascoAtual + estagio.autoReparoViagem);
      reparado = navio.cascoAtual - antes;
    }
    return { reparado, vinculo: this.estado.vinculo };
  }

  iniciarBatalhaNaval() {
    this.estado.milagreUsadoNaBatalhaAtual = false;
  }

  registrarVitoriaNaval(navio = null) {
    this.estado.batalhasSobrevividas += 1;
    if (navio?.nome) this.estado.nomeNavioVinculado = navio.nome;
    this.alterarVinculo(5, 'vitoria_naval');
    return this.obterEstado();
  }

  tentarMilagreSalvamento(navio) {
    const estagio = this.obterEstagio();
    if (!navio || !estagio.permiteMilagre || this.estado.milagreUsadoNaBatalhaAtual) {
      return { ativado: false };
    }

    this.estado.milagreUsadoNaBatalhaAtual = true;
    this.estado.manifestacoesRegistradas += 1;
    const cascoSalvo = Math.max(15, Math.round((navio.cascoMax || 100) * estagio.percentualMilagre));
    navio.cascoAtual = cascoSalvo;

    const mensagem = `✨ MILAGRE DO KLABAUTERMANN! Uma figura luminosa de capa de chuva remendou as vigas de ${navio.nome} no último instante, salvando o navio com ${cascoSalvo} de Casco!`;
    this.bus?.emit('klabautermann:milagre', { navio: navio.nome, cascoSalvo, mensagem });
    return {
      ativado: true,
      cascoSalvo,
      mensagem
    };
  }

  serializar() {
    return structuredClone(this.estado);
  }

  restaurar(dadosSalvos) {
    this.resetar();
    if (!dadosSalvos || typeof dadosSalvos !== 'object') return;
    this.estado = {
      ...this.estado,
      ...structuredClone(dadosSalvos)
    };
  }
}
