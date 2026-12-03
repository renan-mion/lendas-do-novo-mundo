import { CharacterRigResolver } from '../entities/character/appearance/CharacterRigResolver.js';
import { CharacterPartsManifestValidator } from '../entities/character/appearance/CharacterPartsManifestValidator.js';
import {
  DIRECOES_PERSONAGEM,
  ESTADOS_ANIMACAO_PERSONAGEM,
  FORMATOS_CORPO_PERMITIDOS,
  STATUS_DISPONIBILIDADE_ASSET
} from '../entities/character/appearance/CharacterAppearanceContract.js';
import { ORDEM_CAMADAS_MODULARES } from '../entities/character/appearance/CharacterLayerComposer.js';

const ASSINATURA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const CAMADAS_MODULARES_SET = new Set(ORDEM_CAMADAS_MODULARES);

function lerUint32BE(bytes, offset) {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>> 0
  );
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Inspeciona um buffer binário PNG puro (sem dependências externas):
 * - Valida assinatura PNG e chunk IHDR
 * - Extrai largura, altura, bitDepth, colorType e presença de canal alfa (RGBA / GA / tRNS)
 * - Quando `inflateFn` é fornecido (ex.: `zlib.inflateSync` em Node), decodifica os scanlines IDAT
 *   para medir transparência real, margens vazias (topo/base/esquerda/direita) e área útil (bounding box).
 */
export function inspecionarBufferPNG(bufferEntrada, opcoes = {}) {
  const bytes =
    bufferEntrada instanceof Uint8Array
      ? bufferEntrada
      : ArrayBuffer.isView(bufferEntrada)
      ? new Uint8Array(bufferEntrada.buffer, bufferEntrada.byteOffset, bufferEntrada.byteLength)
      : null;

  if (!bytes || bytes.length < 33) {
    return { valido: false, erro: 'Arquivo vazio ou menor que cabeçalho PNG mínimo.' };
  }

  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== ASSINATURA_PNG[i]) {
      return { valido: false, erro: 'Assinatura binária PNG inválida.' };
    }
  }

  let offset = 8;
  let largura = 0;
  let altura = 0;
  let bitDepth = 0;
  let colorType = 0;
  let possuiTRNS = false;
  let possuiIEND = false;
  const blocosIDAT = [];

  while (offset + 12 <= bytes.length) {
    const tamanho = lerUint32BE(bytes, offset);
    const tipo = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );
    const inicioDados = offset + 8;
    const fimDados = inicioDados + tamanho;
    if (fimDados + 4 > bytes.length) {
      return { valido: false, erro: `Chunk PNG "${tipo}" truncado ou corrompido.` };
    }

    if (tipo === 'IHDR') {
      if (tamanho !== 13) return { valido: false, erro: 'Chunk IHDR com tamanho inválido.' };
      largura = lerUint32BE(bytes, inicioDados);
      altura = lerUint32BE(bytes, inicioDados + 4);
      bitDepth = bytes[inicioDados + 8];
      colorType = bytes[inicioDados + 9];
    } else if (tipo === 'tRNS') {
      possuiTRNS = true;
    } else if (tipo === 'IDAT') {
      blocosIDAT.push(bytes.subarray(inicioDados, fimDados));
    } else if (tipo === 'IEND') {
      possuiIEND = true;
      break;
    }
    offset = fimDados + 4;
  }

  if (largura <= 0 || altura <= 0) {
    return { valido: false, erro: 'Dimensões IHDR inválidas ou ausentes.' };
  }
  if (!possuiIEND) {
    return { valido: false, erro: 'PNG incompleto (chunk IEND ausente).' };
  }

  // colorType 6 = RGBA, 4 = Grayscale+Alpha, ou tRNS em indexed/RGB/gray
  const possuiCanalAlfa = colorType === 6 || colorType === 4 || possuiTRNS;
  let analisePixels = null;

  if (
    typeof opcoes.inflateFn === 'function' &&
    blocosIDAT.length > 0 &&
    bitDepth === 8 &&
    (colorType === 6 || colorType === 4)
  ) {
    try {
      const totalLen = blocosIDAT.reduce((acc, b) => acc + b.length, 0);
      const unido = new Uint8Array(totalLen);
      let pos = 0;
      for (const b of blocosIDAT) {
        unido.set(b, pos);
        pos += b.length;
      }

      const bruto = opcoes.inflateFn(unido);
      const bpp = colorType === 6 ? 4 : 2;
      const stride = largura * bpp;

      if (bruto.length >= (stride + 1) * altura) {
        const reconstruido = new Uint8Array(stride * altura);
        for (let y = 0; y < altura; y++) {
          const filtro = bruto[y * (stride + 1)];
          const rowSrc = y * (stride + 1) + 1;
          const rowDst = y * stride;
          for (let i = 0; i < stride; i++) {
            const xVal = bruto[rowSrc + i];
            const a = i >= bpp ? reconstruido[rowDst + i - bpp] : 0;
            const b = y > 0 ? reconstruido[rowDst - stride + i] : 0;
            const c = y > 0 && i >= bpp ? reconstruido[rowDst - stride + i - bpp] : 0;
            let val = xVal;
            if (filtro === 1) val = (xVal + a) & 255;
            else if (filtro === 2) val = (xVal + b) & 255;
            else if (filtro === 3) val = (xVal + ((a + b) >> 1)) & 255;
            else if (filtro === 4) val = (xVal + paethPredictor(a, b, c)) & 255;
            reconstruido[rowDst + i] = val;
          }
        }

        let minX = largura;
        let minY = altura;
        let maxX = -1;
        let maxY = -1;
        let pixelsTransparentes = 0;
        let pixelsOpacos = 0;
        const totalPixels = largura * altura;

        for (let y = 0; y < altura; y++) {
          for (let x = 0; x < largura; x++) {
            const alpha = reconstruido[y * stride + x * bpp + (bpp - 1)];
            if (alpha === 0) {
              pixelsTransparentes += 1;
            } else {
              pixelsOpacos += 1;
              if (x < minX) minX = x;
              if (y < minY) minY = y;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
            }
          }
        }

        const possuiConteudoVisivel = pixelsOpacos > 0;
        analisePixels = {
          totalPixels,
          pixelsTransparentes,
          pixelsOpacos,
          possuiTransparenciaReal: pixelsTransparentes > 0,
          margens: possuiConteudoVisivel
            ? {
                esquerda: minX,
                direita: largura - 1 - maxX,
                superior: minY,
                inferior: altura - 1 - maxY
              }
            : { esquerda: largura, direita: largura, superior: altura, inferior: altura },
          areaUtil: possuiConteudoVisivel
            ? {
                x: minX,
                y: minY,
                largura: maxX - minX + 1,
                altura: maxY - minY + 1
              }
            : { x: 0, y: 0, largura: 0, altura: 0 }
        };
      }
    } catch {
      analisePixels = null;
    }
  }

  return {
    valido: true,
    largura,
    altura,
    bitDepth,
    colorType,
    possuiCanalAlfa,
    analisePixels
  };
}

/**
 * Ferramenta de desenvolvimento preparada para importação e validação em lote
 * dos futuros assets PNG HD de personagens na Etapa 24.6.
 *
 * Regras de segurança do manifesto:
 * - Nunca aprova nem promove automaticamente peças `planejado` para `disponivel`.
 * - Nunca inventa caminhos ou metadados faltantes.
 * - Arquivos inválidos são sempre mantidos fora do conjunto de peças disponíveis.
 */
export class ModularCharacterAssetImporter {
  constructor(opcoes = {}) {
    this.rigResolver = opcoes.rigResolver || new CharacterRigResolver();
    this.manifestValidator = opcoes.manifestValidator || new CharacterPartsManifestValidator();
    this.inflateFn = typeof opcoes.inflateFn === 'function' ? opcoes.inflateFn : null;
    this.fsAdapter = opcoes.fsAdapter || null;
  }

  async obterInflateFn() {
    if (this.inflateFn) return this.inflateFn;
    try {
      const zlib = await import('node:zlib');
      this.inflateFn = (buf) => zlib.inflateSync(buf);
      return this.inflateFn;
    } catch {
      return null;
    }
  }

  async obterFsAdapter() {
    if (this.fsAdapter) return this.fsAdapter;
    try {
      const fs = await import('node:fs');
      const path = await import('node:path');
      this.fsAdapter = {
        existsSync: (p) => fs.existsSync(p),
        readFileSync: (p) => fs.readFileSync(p),
        listarPngsRecursivo: (dirBase) => {
          const encontrados = [];
          const visitar = (dirAtual) => {
            if (!fs.existsSync(dirAtual)) return;
            for (const entry of fs.readdirSync(dirAtual, { withFileTypes: true })) {
              const completo = path.join(dirAtual, entry.name);
              if (entry.isDirectory()) {
                visitar(completo);
              } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.png')) {
                encontrados.push(completo);
              }
            }
          };
          visitar(dirBase);
          return encontrados.sort();
        }
      };
      return this.fsAdapter;
    } catch {
      return null;
    }
  }

  /**
   * Valida um único candidato de asset PNG (buffer + metadados declarados)
   * contra regras de formato, transparência, dimensões, margens, rig, camada e âncoras.
   */
  async validarCandidatoAsset(candidato, contexto = {}) {
    const erros = [];
    const avisos = [];
    const meta = candidato?.metadados || {};
    const caminho = candidato?.caminho || meta.caminho || null;

    if (!caminho || typeof caminho !== 'string') {
      erros.push('Caminho do arquivo PNG não informado.');
    } else if (!caminho.toLowerCase().endsWith('.png')) {
      erros.push(`Arquivo "${caminho}" não possui extensão .png.`);
    }

    // 1. Verificação de existência física e inspeção binária PNG
    let infoPng = null;
    let buffer = candidato?.buffer || null;
    if (!buffer && caminho && contexto.fsAdapter) {
      if (!contexto.fsAdapter.existsSync(caminho)) {
        erros.push(`Caminho inexistente no disco: "${caminho}".`);
      } else {
        buffer = contexto.fsAdapter.readFileSync(caminho);
      }
    }

    if (buffer) {
      const inflateFn = await this.obterInflateFn();
      infoPng = inspecionarBufferPNG(buffer, { inflateFn });
      if (!infoPng.valido) {
        erros.push(`PNG inválido em "${caminho || meta.id || '?'}": ${infoPng.erro}`);
      } else {
        if (!infoPng.possuiCanalAlfa) {
          erros.push(`PNG "${caminho || meta.id}" não possui canal alfa/transparência (colorType=${infoPng.colorType}).`);
        }
        if (infoPng.analisePixels) {
          if (infoPng.analisePixels.pixelsOpacos === 0) {
            erros.push(`PNG "${caminho || meta.id}" está completamente vazio (0 pixels opacos).`);
          } else if (!infoPng.analisePixels.possuiTransparenciaReal) {
            avisos.push(`PNG "${caminho || meta.id}" possui canal alfa mas 0 pixels transparentes (verifique fundo sólido).`);
          }
        }
      }
    } else if (erros.length === 0) {
      erros.push(`Conteúdo binário indisponível para "${caminho}".`);
    }

    // 2. Validação de metadados obrigatórios (nunca inventa metadados faltantes!)
    if (!meta.id || typeof meta.id !== 'string' || !meta.id.trim()) {
      erros.push('Metadado obrigatório ausente: "id".');
    }
    if (!meta.nome || typeof meta.nome !== 'string' || !meta.nome.trim()) {
      erros.push(`Metadado obrigatório ausente em "${meta.id || '?'}": "nome".`);
    }
    if (!meta.categoria || typeof meta.categoria !== 'string') {
      erros.push(`Metadado obrigatório ausente em "${meta.id || '?'}": "categoria".`);
    }
    if (!meta.camada || !CAMADAS_MODULARES_SET.has(meta.camada)) {
      erros.push(`Camada inválida ou ausente em "${meta.id || '?'}": "${meta.camada}".`);
    }

    // 3. Rigs e âncoras
    const rigsAlvo = Array.isArray(meta.rigsCompativeis) && meta.rigsCompativeis.length > 0
      ? meta.rigsCompativeis
      : meta.rigId
      ? [meta.rigId]
      : [];

    if (rigsAlvo.length === 0) {
      erros.push(`Metadado obrigatório ausente em "${meta.id || '?'}": "rigId" ou "rigsCompativeis".`);
    } else {
      for (const rId of rigsAlvo) {
        if (rId !== '*' && !this.rigResolver.possuiRig(rId)) {
          erros.push(`Rig inexistente referenciado por "${meta.id || '?'}": "${rId}".`);
        }
      }
    }

    // 4. Dimensões e alinhamento de quadro
    const fw = meta.dimensoes?.frameWidth || meta.frameWidth || 0;
    const fh = meta.dimensoes?.frameHeight || meta.frameHeight || 0;
    if (fw <= 0 || fh <= 0) {
      erros.push(`Dimensões de frame (frameWidth/frameHeight) obrigatórias e > 0 em "${meta.id || '?'}".`);
    } else if (infoPng?.valido) {
      if (infoPng.largura < fw || infoPng.altura < fh) {
        erros.push(`PNG (${infoPng.largura}x${infoPng.altura}) menor que o quadro declarado (${fw}x${fh}).`);
      }
      if (infoPng.largura % fw !== 0 || infoPng.altura % fh !== 0) {
        erros.push(`Dimensões do PNG (${infoPng.largura}x${infoPng.altura}) não são múltiplas do frame (${fw}x${fh}).`);
      }
    }

    // 5. Validação de âncora declarada
    const ancora = meta.ancoras || null;
    if (ancora) {
      if (
        typeof ancora.origemX !== 'number' ||
        ancora.origemX < 0 ||
        ancora.origemX > 1 ||
        typeof ancora.origemY !== 'number' ||
        ancora.origemY < 0 ||
        ancora.origemY > 1
      ) {
        erros.push(`Âncora inválida em "${meta.id || '?'}": origemX e origemY devem estar entre 0 e 1.`);
      }
      const rigRef = rigsAlvo.find((r) => r !== '*' && this.rigResolver.possuiRig(r)) || 'humanoide_padrao';
      if (ancora.pontoAncora) {
        const ancRes = this.rigResolver.resolverAncora({ rigId: rigRef, ponto: ancora.pontoAncora });
        if (!ancRes) {
          erros.push(`Ponto de âncora desconhecido "${ancora.pontoAncora}" no rig "${rigRef}".`);
        }
      }
    } else {
      avisos.push(`Âncoras não informadas em "${meta.id || '?'}"; verifique antes da aprovação final.`);
    }

    // 6. Direções, animações e formatos corporais
    for (const dir of meta.direcoesDisponiveis || []) {
      if (!DIRECOES_PERSONAGEM.includes(dir)) {
        erros.push(`Direção inválida em "${meta.id || '?'}": "${dir}".`);
      }
    }
    for (const anim of meta.estadosAnimacaoDisponiveis || []) {
      if (!ESTADOS_ANIMACAO_PERSONAGEM.includes(anim)) {
        erros.push(`Estado de animação inválido em "${meta.id || '?'}": "${anim}".`);
      }
    }
    for (const fmt of meta.formatosCorpoCompativeis || []) {
      if (fmt !== '*' && !FORMATOS_CORPO_PERMITIDOS.includes(fmt)) {
        erros.push(`Formato corporal inválido em "${meta.id || '?'}": "${fmt}".`);
      }
    }

    // 7. Detecção de duplicidades no lote e no manifesto atual
    if (meta.id && contexto.idsLote?.has(meta.id)) {
      erros.push(`ID duplicado no lote de importação: "${meta.id}".`);
    }
    if (meta.nome && contexto.nomesLote?.has(meta.nome.toLowerCase())) {
      erros.push(`Nome duplicado no lote de importação: "${meta.nome}".`);
    }
    if (meta.id && !meta.atualizarExistente && contexto.idsExistentes?.has(meta.id)) {
      avisos.push(`ID "${meta.id}" já existe no manifesto (permanece protegido até revisão explícita).`);
    }

    const valido = erros.length === 0;
    const sugestaoManifesto = valido ? this.sugerirRegistroManifesto(meta, caminho, infoPng) : null;

    return {
      valido,
      id: meta.id || null,
      nome: meta.nome || null,
      caminho,
      infoPng,
      erros,
      avisos,
      sugestaoManifesto
    };
  }

  /**
   * Gera uma sugestão de entrada para `character_parts_manifest.json` SEM aprová-la automaticamente
   * e mantendo `statusDisponibilidade: "planejado"` e `caminho: null` até revisão explícita.
   */
  sugerirRegistroManifesto(meta, caminhoRelativo, infoPng = null) {
    return {
      aprovadoAutomaticamente: false,
      requerRevisaoManual: true,
      caminhoValidado: caminhoRelativo,
      entradaSugerida: {
        id: meta.id,
        nome: meta.nome,
        categoria: meta.categoria,
        subcategoria: meta.subcategoria || meta.categoria,
        camada: meta.camada,
        caminho: null, // Segurança: jamais promove automaticamente para caminho ativo
        caminhoPrevisto: caminhoRelativo,
        racasCompativeis: meta.racasCompativeis || ['*'],
        rigsCompativeis: meta.rigsCompativeis || (meta.rigId ? [meta.rigId] : ['humanoide_padrao']),
        formatosCorpoCompativeis: meta.formatosCorpoCompativeis || ['*'],
        direcoesDisponiveis: meta.direcoesDisponiveis || [...DIRECOES_PERSONAGEM],
        estadosAnimacaoDisponiveis: meta.estadosAnimacaoDisponiveis || ['idle', 'walk'],
        dimensoes: {
          frameWidth: meta.dimensoes?.frameWidth || meta.frameWidth || infoPng?.largura || 64,
          frameHeight: meta.dimensoes?.frameHeight || meta.frameHeight || infoPng?.altura || 64
        },
        ancoras: meta.ancoras || { origemX: 0.5, origemY: 0.875, pontoAncora: 'pes' },
        ordemComposicao: meta.ordemComposicao ?? Math.max(1, ORDEM_CAMADAS_MODULARES.indexOf(meta.camada) + 1),
        recolorivel: meta.recolorivel !== false,
        paletaAplicavel: meta.paletaAplicavel || 'livre',
        permiteEspelhamento: meta.permiteEspelhamento !== false,
        restricoesCombinacao: meta.restricoesCombinacao || {
          incompativelCom: [],
          socketsOcupados: [],
          requisitosAnatomicos: []
        },
        statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.PLANEJADO
      }
    };
  }

  /**
   * Valida um lote de candidatos PNG (útil para a Etapa 24.6 e testes unitários).
   */
  async validarLote(candidatos = []) {
    const fsAdapter = await this.obterFsAdapter();
    const idsExistentes = new Set((this.manifestValidator.manifesto?.pecas || []).map((p) => p.id));
    const idsLote = new Set();
    const nomesLote = new Set();
    const resultados = [];

    for (const cand of candidatos) {
      const res = await this.validarCandidatoAsset(cand, {
        fsAdapter,
        idsExistentes,
        idsLote,
        nomesLote
      });
      if (cand?.metadados?.id) idsLote.add(cand.metadados.id);
      if (cand?.metadados?.nome) nomesLote.add(cand.metadados.nome.toLowerCase());
      resultados.push(res);
    }

    const validos = resultados.filter((r) => r.valido);
    const invalidos = resultados.filter((r) => !r.valido);

    return {
      ok: invalidos.length === 0,
      totalAnalisados: resultados.length,
      totalValidos: validos.length,
      totalInvalidos: invalidos.length,
      sugestoesNaoAprovadas: validos.map((v) => v.sugestaoManifesto),
      resultados
    };
  }

  /**
   * Lê um diretório real (em ambiente Node/dev), identifica arquivos `.png` e valida em lote
   * usando metadados fornecidos em `metadadosPorArquivo` (chaveado pelo caminho relativo ou nome).
   */
  async validarDiretorio(diretorioRaiz, metadadosPorArquivo = {}) {
    const fsAdapter = await this.obterFsAdapter();
    if (!fsAdapter) {
      return {
        ok: false,
        erro: 'Leitura de diretório indisponível fora do ambiente Node/dev.',
        totalAnalisados: 0,
        resultados: []
      };
    }

    if (!fsAdapter.existsSync(diretorioRaiz)) {
      return {
        ok: false,
        erro: `Diretório inexistente: "${diretorioRaiz}".`,
        totalAnalisados: 0,
        resultados: []
      };
    }

    const arquivos = fsAdapter.listarPngsRecursivo(diretorioRaiz);
    const candidatos = arquivos.map((caminhoCompleto) => {
      const nomeArq = caminhoCompleto.split(/[\\/]/).pop();
      const meta = metadadosPorArquivo[caminhoCompleto] || metadadosPorArquivo[nomeArq] || {};
      return { caminho: caminhoCompleto, metadados: meta };
    });

    const relatorio = await this.validarLote(candidatos);
    return {
      diretorioRaiz,
      arquivosPngEncontrados: arquivos.length,
      ...relatorio
    };
  }

  /**
   * Aplica sugestões validadas em uma CÓPIA do manifesto SOMENTE quando:
   * 1. `aprovacaoExplicita === true`
   * 2. Todas as entradas do relatório passaram nas validações obrigatórias
   * 3. O manifesto resultante é aprovado pelo `CharacterPartsManifestValidator`.
   *
   * Nunca muta o manifesto original em caso de rejeição e nunca promove `planejado` para
   * `disponivel` automaticamente sem `promoverParaDisponivel: true` + verificação de arquivo.
   */
  aplicarSugestoesNoManifesto(relatorioLote, manifestoAtual, opcoes = {}) {
    if (!opcoes.aprovacaoExplicita) {
      return {
        ok: false,
        motivo: 'Atualização bloqueada: exige aprovacaoExplicita: true após revisão manual.',
        manifesto: structuredClone(manifestoAtual)
      };
    }

    if (!relatorioLote || relatorioLote.totalInvalidos > 0) {
      return {
        ok: false,
        motivo: 'Atualização bloqueada: existem arquivos inválidos no relatório de validação.',
        manifesto: structuredClone(manifestoAtual)
      };
    }

    const copia = structuredClone(manifestoAtual || { versao: 1, pecas: [] });
    const porId = new Map((copia.pecas || []).map((p, i) => [p.id, i]));

    for (const sug of relatorioLote.sugestoesNaoAprovadas || []) {
      const novaEntrada = structuredClone(sug.entradaSugerida);
      if (opcoes.promoverParaDisponivel) {
        if (typeof opcoes.verificarExistenciaArquivo !== 'function' || !opcoes.verificarExistenciaArquivo(sug.caminhoValidado)) {
          return {
            ok: false,
            motivo: `Promoção bloqueada: arquivo físico não confirmado para "${novaEntrada.id}" (${sug.caminhoValidado}).`,
            manifesto: structuredClone(manifestoAtual)
          };
        }
        novaEntrada.caminho = sug.caminhoValidado;
        novaEntrada.statusDisponibilidade = STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL;
      }

      if (porId.has(novaEntrada.id)) {
        copia.pecas[porId.get(novaEntrada.id)] = novaEntrada;
      } else {
        porId.set(novaEntrada.id, copia.pecas.length);
        copia.pecas.push(novaEntrada);
      }
    }

    const checkFinal = this.manifestValidator.validarManifesto(copia, {
      verificarExistenciaArquivo: opcoes.verificarExistenciaArquivo
    });
    if (!checkFinal.valido) {
      return {
        ok: false,
        motivo: `Manifesto resultante rejeitado: ${checkFinal.erros.join(' ')}`,
        manifesto: structuredClone(manifestoAtual)
      };
    }

    return {
      ok: true,
      totalAplicados: (relatorioLote.sugestoesNaoAprovadas || []).length,
      manifesto: copia
    };
  }
}
