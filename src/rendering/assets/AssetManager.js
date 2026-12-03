import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { PlaceholderTextureBuilder } from './PlaceholderTextureBuilder.js';
import { AssetPathResolver } from './AssetPathResolver.js';
import { AssetRegistry, STATUS_ARTE } from './AssetRegistry.js';
import { AssetManifestValidator } from './AssetManifestValidator.js';
import { resolverPerfilDesempenho } from './PerformanceBudgetProfile.js';

/**
 * Gerenciador definitivo de recursos gráficos em Pixel Art HD (Etapa 22.1).
 *
 * Responsabilidades:
 * - Registrar e validar o manifesto v2 (com retrocompatibilidade v1) via AssetRegistry
 * - Normalizar caminhos multiplataforma (Web, Electron file://, Capacitor Android)
 * - Controlar cache de texturas, suporte a atlas e carregamento sob demanda por bioma/ilha/categoria
 * - Separar estritamente assets artísticos definitivos de placeholders temporários
 *   (nunca permitindo confusão silenciosa entre placeholder e arte final)
 * - Gerar relatórios de recursos ausentes e gerenciar descarte de memória para mobile.
 */
export class AssetManager {
  constructor(scene, bus = null, configSprites = {}, opcoes = {}) {
    this.scene = scene;
    this.bus = bus;
    this.platformManager = opcoes.platformManager || null;
    this.perfilDesempenho = opcoes.perfilDesempenho || resolverPerfilDesempenho(this.platformManager);
    this.pathResolver = opcoes.pathResolver || new AssetPathResolver();
    this.registry = opcoes.registry || new AssetRegistry(this.pathResolver);
    this.validator = opcoes.validator || new AssetManifestValidator(this.pathResolver);
    this.placeholderBuilder = new PlaceholderTextureBuilder(scene, configSprites);

    this.carregados = new Set();
    this.ativosDefinitivos = new Set();
    this.placeholdersAtivos = new Set();
    this.emCarregamento = new Map();
    this.ultimoUsoPorChave = new Map();
    this.chavesMapaAtivo = new Set();
    this.errosRecursos = [];
    this.filaCarga = Promise.resolve();
    this.validacaoManifesto = null;
    this.characterSheetBaker = opcoes.characterSheetBaker || null;
  }

  vincularCena(novaCena) {
    if (!novaCena) return;
    this.scene = novaCena;
    if (this.placeholderBuilder) {
      this.placeholderBuilder.scene = novaCena;
    }
    if (this.characterSheetBaker) {
      this.characterSheetBaker.vincularCena?.(novaCena);
    }
  }

  vincularCharacterSheetBaker(baker) {
    this.characterSheetBaker = baker || null;
    if (this.characterSheetBaker && this.scene) {
      this.characterSheetBaker.vincularCena?.(this.scene);
    }
  }

  obterPlataformaAtual() {
    if (this.platformManager?.isMobile?.()) return 'mobile';
    if (this.platformManager?.isDesktop?.()) return 'desktop';
    return 'web';
  }

  registrarManifesto(manifesto) {
    this.validacaoManifesto = this.validator.validarManifesto(manifesto);
    const resumoRegistro = this.registry.carregarManifesto(manifesto);
    return {
      validacao: this.validacaoManifesto,
      registro: resumoRegistro
    };
  }

  obterMetadados(chave) {
    return this.registry.obter(chave);
  }

  estaCarregado(chave) {
    return this.carregados.has(chave) || Boolean(this.scene?.textures?.exists(chave));
  }

  ehPlaceholder(chave) {
    return this.placeholdersAtivos.has(chave);
  }

  /**
   * Retorna true SOMENTE quando o asset PNG definitivo foi carregado com sucesso
   * e não foi substituído por placeholder temporário.
   */
  ehAssetDefinitivo(chave) {
    return this.ativosDefinitivos.has(chave) && !this.placeholdersAtivos.has(chave);
  }

  obterStatusRecurso(chave) {
    if (this.ehAssetDefinitivo(chave)) return STATUS_ARTE.DEFINITIVO;
    if (this.ehPlaceholder(chave)) return STATUS_ARTE.PLACEHOLDER_TEMPORARIO;
    return STATUS_ARTE.PENDENTE;
  }

  registrarUso(chave) {
    if (chave) this.ultimoUsoPorChave.set(chave, Date.now());
  }

  obterRelatorioRecursos() {
    return {
      totalDeclarados: this.registry.listarTodos().length,
      totalCarregados: this.carregados.size,
      totalDefinitivos: this.ativosDefinitivos.size,
      totalPlaceholders: this.placeholdersAtivos.size,
      definitivos: [...this.ativosDefinitivos],
      placeholders: [...this.placeholdersAtivos],
      erros: [...this.errosRecursos],
      validacaoManifesto: this.validacaoManifesto,
      perfilDesempenho: this.perfilDesempenho.id
    };
  }

  /**
   * Carrega manifesto completo (mantém 100% compatibilidade com BootScene e testes v1)
   * ou somente recursos críticos quando `opcoes.somenteCriticos === true`.
   */
  async carregarManifesto(manifesto, opcoes = {}) {
    if (!manifesto) return this.obterRelatorioRecursos();

    this.registrarManifesto(manifesto);

    if (opcoes.somenteCriticos) {
      const criticos = this.registry.buscar({ carregamento: 'critico' });
      await this.carregarRegistros(criticos);
    } else {
      const tarefas = [];
      for (const ts of manifesto.tilesets || []) {
        tarefas.push(this.carregarTileset(ts));
      }
      for (const ss of manifesto.spritesheets || []) {
        tarefas.push(this.carregarSpritesheet(ss));
      }
      for (const img of manifesto.imagens || []) {
        tarefas.push(this.carregarImagem(img));
      }
      for (const atl of manifesto.atlas || []) {
        tarefas.push(this.carregarAtlas(atl));
      }
      await Promise.all(tarefas);
    }

    const relatorio = this.obterRelatorioRecursos();
    this.bus?.emit(EVENTOS_JOGO.ASSETS_PRONTOS, relatorio);
    return relatorio;
  }

  /**
   * Carregamento sob demanda por bioma (evita carregar recursos de todas as ilhas no boot).
   */
  async carregarPorBioma(bioma, incluirGlobais = true) {
    const registros = this.registry.listarPorBioma(bioma, incluirGlobais);
    return this.carregarRegistros(registros);
  }

  async carregarPorCategoria(categoria, bioma = null) {
    const registros = this.registry.buscar({ categoria, bioma });
    return this.carregarRegistros(registros);
  }

  async carregarPorIds(ids = []) {
    const registros = ids.map((id) => this.registry.obter(id)).filter(Boolean);
    const rel = await this.carregarRegistros(registros);
    this.aplicarOrcamentoMemoria();
    return rel;
  }

  /**
   * Carrega sob demanda um subconjunto ou toda uma biblioteca externa integrada
   * (ex.: 'lendas-assets-v1'), respeitando o orçamento de memória da plataforma.
   */
  async carregarPorBiblioteca(bibliotecaOrigem = 'lendas-assets-v1', opcoes = {}) {
    let registros = this.registry.listarPorBiblioteca(bibliotecaOrigem);
    if (opcoes.categoriaBiblioteca) {
      registros = registros.filter((r) => r.categoriaBiblioteca === opcoes.categoriaBiblioteca);
    }
    if (opcoes.tipoAsset) {
      registros = registros.filter((r) => r.tipoAsset === opcoes.tipoAsset);
    }
    if (typeof opcoes.limite === 'number' && opcoes.limite > 0) {
      registros = registros.slice(0, opcoes.limite);
    }
    const rel = await this.carregarRegistros(registros);
    this.aplicarOrcamentoMemoria();
    return rel;
  }

  async carregarPorTipoAsset(tipoAsset, bibliotecaOrigem = null) {
    const registros = this.registry.listarPorTipoAsset(tipoAsset, bibliotecaOrigem);
    const rel = await this.carregarRegistros(registros);
    this.aplicarOrcamentoMemoria();
    return rel;
  }

  /**
   * Carrega sob demanda apenas os recursos necessários para o mapa/ilha atual.
   */
  async carregarParaMapa(mapaDados, opcoes = {}) {
    if (!mapaDados) return this.obterRelatorioRecursos();
    const idsNecessarios = new Set(Array.isArray(opcoes.assetIdsExtras) ? opcoes.assetIdsExtras : []);

    if (mapaDados.tileset?.chave) idsNecessarios.add(mapaDados.tileset.chave);
    for (const bld of mapaDados.construcoesMultitile || []) {
      if (bld.chaveTextura) idsNecessarios.add(bld.chaveTextura);
    }
    for (const dec of mapaDados.decoracoes || []) {
      if (dec.chave) idsNecessarios.add(dec.chave);
    }
    for (const obj of mapaDados.objetosCenario || []) {
      if (obj.assetId || obj.chave) idsNecessarios.add(obj.assetId || obj.chave);
    }

    if (!mapaDados.ehInterior && mapaDados.composicaoVisual) {
      const comp = mapaDados.composicaoVisual;
      for (const cfg of Object.values(comp.construcoes || {})) {
        if (cfg?.assetId) idsNecessarios.add(cfg.assetId);
      }
      for (const lista of Object.values(comp.decoracoesPorChave || {})) {
        for (const aid of lista || []) idsNecessarios.add(aid);
      }
      for (const el of comp.elementos || []) {
        if (el?.assetId) idsNecessarios.add(el.assetId);
      }
    }

    if (!mapaDados.ehInterior && opcoes.visualProfileResolver?.listarAssetIdsParaMapa) {
      for (const aid of opcoes.visualProfileResolver.listarAssetIdsParaMapa(mapaDados)) {
        idsNecessarios.add(aid);
      }
    }

    const porBioma = this.registry.listarPorBioma(mapaDados.bioma || 'tropical', true);
    for (const reg of porBioma) {
      if (idsNecessarios.has(reg.id) || reg.carregamento === 'critico') {
        idsNecessarios.add(reg.id);
      }
    }

    this.chavesMapaAtivo = new Set(idsNecessarios);

    const registros = [...idsNecessarios].map((id) => this.registry.obter(id)).filter(Boolean);
    const imagensLote = registros.filter((r) => r.tipo === 'imagem');
    const outrosRegistros = registros.filter((r) => r.tipo !== 'imagem');

    if (outrosRegistros.length > 0) {
      await this.carregarRegistros(outrosRegistros);
    }
    if (imagensLote.length > 0) {
      await this.carregarLoteImagens(imagensLote, { onProgress: opcoes.onProgress });
    } else if (typeof opcoes.onProgress === 'function') {
      opcoes.onProgress(1);
    }

    this.aplicarOrcamentoMemoria();
    return this.obterRelatorioRecursos();
  }

  /**
   * Carrega múltiplas imagens PNG em um único ciclo do Phaser Loader (evita dezenas de
   * ciclos sequenciais de load.start(), garantindo carregamento rápido em Web/Electron/Android).
   */
  async carregarLoteImagens(registros = [], opcoes = {}) {
    const pendentes = [];
    for (const reg of registros) {
      const key = reg.chave || reg.id;
      if (!key) continue;
      if (this.estaCarregado(key)) {
        this.registrarUso(key);
        continue;
      }
      pendentes.push(reg);
    }

    if (pendentes.length === 0) {
      if (typeof opcoes.onProgress === 'function') opcoes.onProgress(1);
      return this.obterRelatorioRecursos();
    }

    const executarLote = () =>
      new Promise((resolve) => {
        const cenaParada =
          this.scene?.sys?.settings?.status !== undefined &&
          this.scene.sys.settings.status >= 7;

        if (!this.scene?.load || cenaParada) {
          for (const reg of pendentes) {
            const key = reg.chave || reg.id;
            this.placeholderBuilder.criarPlaceholderImagem(
              key,
              reg.dimensoes?.largura || 32,
              reg.dimensoes?.altura || 32,
              key.slice(0, 6)
            );
            this.carregados.add(key);
            this.placeholdersAtivos.add(key);
            this.ativosDefinitivos.delete(key);
            this.registrarUso(key);
          }
          resolve();
          return;
        }

        const plataforma = this.obterPlataformaAtual();
        const falhas = new Set();
        const chavesLote = new Map();
        let resolvido = false;
        let timeoutId = null;

        const onProgressoPhaser = (valor) => {
          if (typeof opcoes.onProgress === 'function') {
            opcoes.onProgress(Math.max(0, Math.min(1, Number(valor) || 0)));
          }
        };

        const finalizar = () => {
          if (resolvido) return;
          resolvido = true;
          if (timeoutId !== null) clearTimeout(timeoutId);
          this.scene.load.off('loaderror', onErro);
          this.scene.load.off?.('progress', onProgressoPhaser);

          for (const [key, reg] of chavesLote.entries()) {
            if (falhas.has(key) || !this.scene.textures.exists(key)) {
              this.placeholderBuilder.criarPlaceholderImagem(
                key,
                reg.dimensoes?.largura || 32,
                reg.dimensoes?.altura || 32,
                key.slice(0, 6)
              );
              this.placeholdersAtivos.add(key);
              this.ativosDefinitivos.delete(key);
            } else {
              this.placeholdersAtivos.delete(key);
              this.ativosDefinitivos.add(key);
            }
            this.carregados.add(key);
            this.registrarUso(key);
          }
          if (typeof opcoes.onProgress === 'function') opcoes.onProgress(1);
          resolve();
        };

        const onErro = (fileObj) => {
          const fk = fileObj?.key;
          if (fk && chavesLote.has(fk)) {
            falhas.add(fk);
            const reg = chavesLote.get(fk);
            this.registrarErroRecurso(
              fk,
              reg.caminho,
              'Arquivo PNG ausente ou inacessível no lote; placeholder temporário ativado.'
            );
          }
        };

        for (const reg of pendentes) {
          const key = reg.chave || reg.id;
          if (this.estaCarregado(key)) {
            this.registrarUso(key);
            continue;
          }
          const caminhoFinal = this.pathResolver.resolverParaLoader(reg.caminho, plataforma);
          if (!caminhoFinal) {
            falhas.add(key);
            chavesLote.set(key, reg);
            continue;
          }
          chavesLote.set(key, reg);
          this.scene.load.image(key, caminhoFinal);
        }

        if (chavesLote.size === 0) {
          resolve();
          return;
        }

        this.scene.load.on('loaderror', onErro);
        this.scene.load.on?.('progress', onProgressoPhaser);
        this.scene.load.once('complete', finalizar);
        if (typeof setTimeout === 'function') {
          timeoutId = setTimeout(() => {
            for (const key of chavesLote.keys()) {
              if (!this.scene.textures.exists(key)) falhas.add(key);
            }
            finalizar();
          }, 8000);
        }
        this.scene.load.start();
      });

    const proxima = this.filaCarga.then(executarLote, executarLote);
    this.filaCarga = proxima.catch(() => {});
    await proxima;
    return this.obterRelatorioRecursos();
  }

  async carregarRegistros(registros = []) {
    const tarefas = registros.map((reg) => {
      if (reg.tipo === 'tileset') {
        return this.carregarTileset({
          chave: reg.id,
          caminho: reg.caminho,
          bioma: reg.bioma,
          larguraTile: reg.dimensoes.frameWidth,
          alturaTile: reg.dimensoes.frameHeight
        });
      }
      if (reg.tipo === 'spritesheet') {
        return this.carregarSpritesheet({
          chave: reg.id,
          caminho: reg.caminho,
          frameWidth: reg.dimensoes.frameWidth,
          frameHeight: reg.dimensoes.frameHeight,
          camada: reg.camada,
          animacoes: reg.animacoes
        });
      }
      if (reg.tipo === 'atlas') {
        return this.carregarAtlas(reg);
      }
      return this.carregarImagem({
        chave: reg.id,
        caminho: reg.caminho,
        largura: reg.dimensoes.largura,
        altura: reg.dimensoes.altura
      });
    });

    await Promise.all(tarefas);
    return this.obterRelatorioRecursos();
  }

  async carregarImagem({ id, chave, caminho, largura = 32, altura = 32 }) {
    const key = chave || id;
    if (this.estaCarregado(key)) {
      this.registrarUso(key);
      return key;
    }
    if (this.emCarregamento.has(key)) return this.emCarregamento.get(key);

    const caminhoFinal = this.pathResolver.resolverParaLoader(caminho, this.obterPlataformaAtual());
    const promessa = this.enfileirarCargaSegura(
      key,
      caminhoFinal,
      () => {
        this.scene.load.image(key, caminhoFinal);
      },
      () => {
        this.placeholderBuilder.criarPlaceholderImagem(key, largura, altura, key.slice(0, 6));
      }
    );

    this.emCarregamento.set(key, promessa);
    const resultado = await promessa;
    this.emCarregamento.delete(key);
    this.registrarUso(key);
    return resultado;
  }

  async carregarTileset({ id, chave, caminho, bioma = 'tropical', larguraTile = 32, alturaTile = 32 }) {
    const key = chave || id;
    if (this.estaCarregado(key)) {
      this.registrarUso(key);
      return key;
    }
    if (this.emCarregamento.has(key)) return this.emCarregamento.get(key);

    const caminhoFinal = this.pathResolver.resolverParaLoader(caminho, this.obterPlataformaAtual());
    const promessa = this.enfileirarCargaSegura(
      key,
      caminhoFinal,
      () => {
        this.scene.load.spritesheet(key, caminhoFinal, {
          frameWidth: larguraTile,
          frameHeight: alturaTile
        });
      },
      () => {
        this.placeholderBuilder.criarPlaceholderTileset(key, bioma, larguraTile, alturaTile);
      }
    );

    this.emCarregamento.set(key, promessa);
    const resultado = await promessa;
    this.emCarregamento.delete(key);
    this.registrarUso(key);
    return resultado;
  }

  async carregarSpritesheet(spec) {
    const key = spec.chave || spec.id;
    const { caminho, frameWidth = 32, frameHeight = 32, camada = 'corpo', animacoes } = spec;
    if (this.estaCarregado(key)) {
      this.registrarAnimacoes(key, animacoes);
      this.registrarUso(key);
      return key;
    }
    if (this.emCarregamento.has(key)) return this.emCarregamento.get(key);

    const caminhoFinal = this.pathResolver.resolverParaLoader(caminho, this.obterPlataformaAtual());
    const promessa = this.enfileirarCargaSegura(
      key,
      caminhoFinal,
      () => {
        this.scene.load.spritesheet(key, caminhoFinal, { frameWidth, frameHeight });
      },
      () => {
        this.placeholderBuilder.criarPlaceholderSpritesheet(key, frameWidth, frameHeight, camada);
      }
    );

    this.emCarregamento.set(key, promessa);
    await promessa;
    this.emCarregamento.delete(key);
    this.registrarAnimacoes(key, animacoes);
    this.registrarUso(key);
    return key;
  }

  async carregarAtlas(spec) {
    const key = spec.chave || spec.id;
    if (this.estaCarregado(key)) {
      this.registrarUso(key);
      return key;
    }
    if (this.emCarregamento.has(key)) return this.emCarregamento.get(key);

    const plataforma = this.obterPlataformaAtual();
    const caminhoImg = this.pathResolver.resolverParaLoader(spec.caminho, plataforma);
    const caminhoJson = this.pathResolver.resolverParaLoader(spec.caminhoAtlasJson || '', plataforma);

    const promessa = this.enfileirarCargaSegura(
      key,
      caminhoImg,
      () => {
        if (typeof this.scene.load.atlas === 'function' && caminhoJson) {
          this.scene.load.atlas(key, caminhoImg, caminhoJson);
        } else {
          this.scene.load.image(key, caminhoImg);
        }
      },
      () => {
        this.placeholderBuilder.criarPlaceholderImagem(
          key,
          spec.dimensoes?.largura || 64,
          spec.dimensoes?.altura || 64,
          'ATLAS'
        );
      }
    );

    this.emCarregamento.set(key, promessa);
    const resultado = await promessa;
    this.emCarregamento.delete(key);
    this.registrarUso(key);
    return resultado;
  }

  registrarAnimacoes(chaveTextura, mapaAnimacoes) {
    if (!mapaAnimacoes || !this.scene?.anims) return;

    for (const [nomeAnim, cfg] of Object.entries(mapaAnimacoes)) {
      const chaveCompleta = `${chaveTextura}:${nomeAnim}`;
      if (this.scene.anims.exists(chaveCompleta)) continue;

      this.scene.anims.create({
        key: chaveCompleta,
        frames: (cfg.frames || [0]).map((frame) => ({ key: chaveTextura, frame })),
        frameRate: cfg.frameRate ?? 8,
        repeat: cfg.repeat ?? -1
      });
    }
  }

  /**
   * Serializa chamadas ao Phaser Loader para evitar condições de corrida quando
   * vários assets são requisitados em paralelo.
   */
  enfileirarCargaSegura(chave, caminho, enfileirarFn, criarPlaceholderFn) {
    const executar = () => this.executarCargaSegura(chave, caminho, enfileirarFn, criarPlaceholderFn);
    const proxima = this.filaCarga.then(executar, executar);
    this.filaCarga = proxima.catch(() => {});
    return proxima;
  }

  executarCargaSegura(chave, caminho, enfileirarFn, criarPlaceholderFn) {
    return new Promise((resolve) => {
      const cenaParada =
        this.scene?.sys?.settings?.status !== undefined &&
        this.scene.sys.settings.status >= 7; // SHUTDOWN / DESTROYED

      if (!this.scene?.load || !caminho || cenaParada) {
        criarPlaceholderFn();
        this.carregados.add(chave);
        this.placeholdersAtivos.add(chave);
        this.ativosDefinitivos.delete(chave);
        this.registrarErroRecurso(chave, caminho || '(vazio)', 'Loader indisponível ou caminho vazio; placeholder temporário ativado.');
        resolve(chave);
        return;
      }

      let falhou = false;
      let resolvido = false;
      let timeoutId = null;

      const finalizar = () => {
        if (resolvido) return;
        resolvido = true;
        if (timeoutId !== null) clearTimeout(timeoutId);
        this.scene.load.off('loaderror', onErro);
        if (falhou || !this.scene.textures.exists(chave)) {
          criarPlaceholderFn();
          this.placeholdersAtivos.add(chave);
          this.ativosDefinitivos.delete(chave);
        } else {
          this.placeholdersAtivos.delete(chave);
          this.ativosDefinitivos.add(chave);
        }
        this.carregados.add(chave);
        resolve(chave);
      };

      const onErro = (fileObj) => {
        if (!fileObj?.key || fileObj.key === chave || fileObj.key === 'any') {
          falhou = true;
          this.registrarErroRecurso(
            chave,
            caminho,
            'Arquivo PNG ausente ou inacessível; placeholder temporário ativado (não é arte definitiva).'
          );
        }
      };

      this.scene.load.on('loaderror', onErro);
      this.scene.load.once('complete', finalizar);
      if (typeof setTimeout === 'function') {
        timeoutId = setTimeout(() => {
          falhou = true;
          finalizar();
        }, 4000);
      }
      enfileirarFn();
      this.scene.load.start();
    });
  }

  descarregarChave(chave) {
    const reg = this.registry.obter(chave);
    if (reg?.carregamento === 'critico') return false;
    if (this.scene?.textures?.exists?.(chave) && typeof this.scene.textures.remove === 'function') {
      this.scene.textures.remove(chave);
    }
    this.carregados.delete(chave);
    this.ativosDefinitivos.delete(chave);
    this.placeholdersAtivos.delete(chave);
    this.ultimoUsoPorChave.delete(chave);
    return true;
  }

  /**
   * Libera texturas não-críticas mais antigas caso o cache exceda o orçamento da plataforma
   * (proteção de RAM/VRAM em dispositivos Android intermediários).
   */
  aplicarOrcamentoMemoria() {
    const limite = this.perfilDesempenho?.maxTexturasCacheNaoCriticas ?? 96;
    const naoCriticas = [...this.carregados].filter((k) => {
      if (this.chavesMapaAtivo.has(k)) return false;
      const reg = this.registry.obter(k);
      return !reg || reg.carregamento !== 'critico';
    });

    if (naoCriticas.length <= limite) return 0;

    naoCriticas.sort(
      (a, b) => (this.ultimoUsoPorChave.get(a) || 0) - (this.ultimoUsoPorChave.get(b) || 0)
    );

    const excedente = naoCriticas.length - limite;
    let removidos = 0;
    for (let i = 0; i < excedente; i++) {
      if (this.descarregarChave(naoCriticas[i])) removidos += 1;
    }
    return removidos;
  }

  registrarErroRecurso(chave, caminho, motivo) {
    const registro = {
      chave,
      caminho,
      motivo,
      origemRecurso: STATUS_ARTE.PLACEHOLDER_TEMPORARIO
    };
    this.errosRecursos.push(registro);
    this.bus?.emit(EVENTOS_JOGO.ASSET_AUSENTE, registro);
  }
}
