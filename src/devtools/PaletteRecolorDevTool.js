import zoroManifestData from '../data/character/zoro_wano_extracted_manifest.json';
import { PaletteRecolorEngine } from '../rendering/animation/PaletteRecolorEngine.js';
import { CharacterRigResolver } from '../entities/character/appearance/CharacterRigResolver.js';

/**
 * Ferramenta de desenvolvimento para inspeção de assets calibrados, máscaras RGBA,
 * comparação de paletas, validação de metadados e geração de relatórios (Etapa 24.7).
 * Estritamente separada da interface normal do jogador.
 */
export class PaletteRecolorDevTool {
  constructor(opcoes = {}) {
    this.manifestoZoro = structuredClone(opcoes.manifestoZoro || zoroManifestData);
    this.recolorEngine = opcoes.recolorEngine || new PaletteRecolorEngine();
    this.rigResolver = opcoes.rigResolver || new CharacterRigResolver();
  }

  listarAssets(filtros = {}) {
    let lista = (this.manifestoZoro.assets || []).map((a) => structuredClone(a));
    if (filtros.categoria) lista = lista.filter((a) => a.categoria === filtros.categoria);
    if (filtros.estadoValidacao) lista = lista.filter((a) => a.estadoValidacao === filtros.estadoValidacao);
    if (filtros.estadoCalibracao) lista = lista.filter((a) => a.estadoCalibracao === filtros.estadoCalibracao);
    if (filtros.apenasRecoloriveis) lista = lista.filter((a) => Boolean(a.recoloracao?.habilitada));
    return lista;
  }

  listarPendentes() {
    return this.listarAssets({ estadoValidacao: 'revisao_manual' });
  }

  obterDetalhesCalibracao(assetId, direcao = 'baixo') {
    const asset = (this.manifestoZoro.assets || []).find((a) => a.id === assetId);
    if (!asset) return null;
    const rigId = asset.rig || 'humanoide_padrao';
    const ponto = asset.ancora?.pontoAncora || 'pes';
    const ancRig = this.rigResolver.resolverAncora({ rigId, ponto, direcao, animacao: 'idle', frameIndex: 0 });
    return {
      id: asset.id,
      categoria: asset.categoria,
      dimensoes: structuredClone(asset.dimensoes),
      areaUtil: structuredClone(asset.areaUtil),
      margemTransparente: structuredClone(asset.margemTransparente),
      estadoValidacao: asset.estadoValidacao,
      estadoCalibracao: asset.estadoCalibracao,
      rig: rigId,
      direcaoConsultada: direcao,
      ancoraAsset: structuredClone(asset.ancora),
      offsetDirecao: asset.offsets?.[direcao] || [0, 0],
      ancoraRigResolvida: ancRig
    };
  }

  compararPaletasEmBuffer(srcRGBA, maskObj, largura, altura, listaPaletas = [], opcoes = {}) {
    return listaPaletas.map((pal) => {
      const id = typeof pal === 'string' ? pal : pal.id || pal.corPrincipal;
      const res = this.recolorEngine.aplicarRecoloracaoRGBA(srcRGBA, maskObj, largura, altura, {
        paletaId: typeof pal === 'string' ? pal : pal.id,
        corPrincipal: typeof pal === 'string' ? pal : pal.corPrincipal,
        regioesCores: opcoes.regioesCores,
        regioesMetadados: opcoes.regioesMetadados
      });
      return {
        paleta: id,
        ok: res.ok,
        pixelsRecoloridos: res.pixelsRecoloridos || 0,
        regioesAplicadas: res.regioesAplicadas || [],
        data: res.data
      };
    });
  }

  validarMetadados() {
    const erros = [];
    const ids = new Set();
    const assets = this.manifestoZoro.assets || [];

    for (const a of assets) {
      if (!a.id || ids.has(a.id)) {
        erros.push(`ID ausente ou duplicado: "${a.id}".`);
      }
      ids.add(a.id);

      if (!a.dimensoes || a.dimensoes.largura <= 0 || a.dimensoes.altura <= 0) {
        erros.push(`Dimensões inválidas em "${a.id}".`);
      }
      if (!a.areaUtil || !a.margemTransparente) {
        erros.push(`Calibração incompleta (areaUtil/margemTransparente) em "${a.id}".`);
      }
      if (!a.rig || !this.rigResolver.possuiRig(a.rig)) {
        erros.push(`Rig inválido em "${a.id}": "${a.rig}".`);
      }
      if (!a.ancora?.pontoAncora) {
        erros.push(`Ponto de âncora ausente em "${a.id}".`);
      } else {
        const ancCheck = this.rigResolver.resolverAncora({ rigId: a.rig, ponto: a.ancora.pontoAncora });
        if (!ancCheck) {
          erros.push(`Âncora "${a.ancora.pontoAncora}" inexistente no rig "${a.rig}" para "${a.id}".`);
        }
      }
      if (a.recoloracao?.habilitada) {
        if (a.estadoValidacao !== 'aprovado') {
          erros.push(`Asset não aprovado "${a.id}" não pode ter recoloração habilitada.`);
        }
        if (!a.recoloracao.mascaraCaminho || !a.recoloracao.mascaraCaminhoFisico) {
          erros.push(`Asset recolorível "${a.id}" sem máscara declarada.`);
        }
        if (!a.recoloracao.regioes || Object.keys(a.recoloracao.regioes).length === 0) {
          erros.push(`Asset recolorível "${a.id}" sem regiões declaradas.`);
        }
      }
    }

    return {
      valido: erros.length === 0,
      totalAssets: assets.length,
      erros
    };
  }

  /**
   * Inspeciona transparência alfa real de um buffer RGBA carregado (Etapa 24.8).
   */
  inspecionarTransparenciaBuffer(rgbaData, largura, altura) {
    const totalPixels = largura * altura;
    let transparentes = 0;
    let semiTransparentes = 0;
    let opacos = 0;
    let hazeResidual = 0;

    for (let i = 0; i < totalPixels * 4; i += 4) {
      const a = rgbaData[i + 3];
      if (a === 0) transparentes += 1;
      else if (a >= 128) opacos += 1;
      else {
        semiTransparentes += 1;
        if (a < 24) hazeResidual += 1;
      }
    }

    return {
      largura,
      altura,
      totalPixels,
      transparentes,
      semiTransparentes,
      opacos,
      hazeResidual,
      transparenciaValida: transparentes > 0 && opacos > 0 && hazeResidual === 0
    };
  }

  /**
   * Gera a configuração pronta para exportar folhas comparativas de paletas sobre assets aprovados.
   */
  exportarConfiguracaoFolhaComparativa(categoria = 'hair', limiteAssets = 6, paletasIds = null) {
    const elegiveis = this.listarAssets({
      categoria,
      estadoValidacao: 'aprovado',
      apenasRecoloriveis: true
    }).slice(0, limiteAssets);

    const politica = this.recolorEngine.obterPoliticaCategoria(categoria);
    const paletasGrupo = politica.paletaGrupo
      ? this.recolorEngine.listarPaletasGrupo(politica.paletaGrupo)
      : [];
    const paletasSelecionadas = Array.isArray(paletasIds) && paletasIds.length > 0
      ? paletasGrupo.filter((p) => paletasIds.includes(p.id))
      : paletasGrupo;

    return {
      categoria,
      totalAssets: elegiveis.length,
      totalPaletas: paletasSelecionadas.length,
      assets: elegiveis.map((a) => ({
        id: a.id,
        caminhoFisico: a.caminhoFisico,
        mascaraCaminhoFisico: a.recoloracao.mascaraCaminhoFisico,
        dimensoes: a.dimensoes
      })),
      paletas: paletasSelecionadas
    };
  }

  gerarRelatorioEtapa24_7() {
    const val = this.validarMetadados();
    const pendentes = this.listarPendentes();
    const recoloriveis = this.listarAssets({ apenasRecoloriveis: true });

    return {
      etapa: '24.7',
      metadadosValidos: val.valido,
      errosMetadados: val.erros,
      totalAssets: val.totalAssets,
      resumoEstados: structuredClone(this.manifestoZoro.resumoEstados),
      resumoCalibracao: structuredClone(this.manifestoZoro.resumoCalibracao),
      resumoRecoloracao: structuredClone(this.manifestoZoro.resumoRecoloracao),
      totalPendentes: pendentes.length,
      totalRecoloriveis: recoloriveis.length
    };
  }
}
