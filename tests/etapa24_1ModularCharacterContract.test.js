import { describe, it, expect, beforeEach } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { AppearanceManager } from '../src/entities/character/appearance/AppearanceManager.js';
import {
  VERSAO_CONTRATO_APARENCIA,
  FORMATOS_CORPO_PERMITIDOS,
  DIRECOES_PERSONAGEM,
  STATUS_DISPONIBILIDADE_ASSET,
  validarEstruturaContrato,
  extrairCamposLegados
} from '../src/entities/character/appearance/CharacterAppearanceContract.js';
import {
  ORDEM_CAMADAS_PERSONAGEM,
  ORDEM_CAMADAS_MODULARES,
  ORDEM_CAMADAS_POR_DIRECAO,
  RESPONSABILIDADES_CAMADAS
} from '../src/entities/character/appearance/CharacterLayerComposer.js';
import { CharacterRigResolver, PONTOS_ANCORA_OBRIGATORIOS } from '../src/entities/character/appearance/CharacterRigResolver.js';
import { CharacterPartsManifestValidator } from '../src/entities/character/appearance/CharacterPartsManifestValidator.js';
import { ProceduralTextureFactory } from '../src/rendering/assets/ProceduralTextureFactory.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { StorageService, CHAVE_SAVE_PADRAO, VERSAO_SCHEMA_SAVE } from '../src/services/persistence/StorageService.js';
import { migrarDadosDoSave } from '../src/services/persistence/SaveMigrations.js';
import { EventBus } from '../src/core/EventBus.js';

describe('Etapa 24.1 — Contrato Modular de Personagens, Rig e Expansão de Dados', () => {
  let appearanceManager;

  beforeEach(() => {
    appearanceManager = new AppearanceManager();
  });

  it('1. Integridade do novo contrato modular v2 e preservação de campos legados', () => {
    const padrao = appearanceManager.criarAparenciaPadrao('humano');
    const check = validarEstruturaContrato(padrao);

    expect(check.valido).toBe(true);
    expect(check.erros).toEqual([]);
    expect(padrao.versaoContrato).toBe(VERSAO_CONTRATO_APARENCIA);
    expect(padrao.anatomia.racaId).toBe('humano');
    expect(padrao.anatomia.rigId).toBe('humanoide_padrao');
    expect(padrao.anatomia.paletaPele.id).toBe('pele_clara_pessego');
    expect(padrao.cabecaERosto.olhos.tipo).toBe('olhos_determinados');
    expect(padrao.cabecaERosto.cabelo.id).toBe('cabelo_curto');
    expect(padrao.vestimentas.top.id).toBe('top_camisa_pirata');
    expect(padrao.acessoriosEEquipamentos.headgear.id).toBe('acc_chapeu_palha');

    // Campos legados permanecem sincronizados e acessíveis via adaptador
    expect(padrao.corRoupa).toBe(padrao.vestuario.top.cor);
    expect(padrao.corCalca).toBe(padrao.vestuario.bottom.cor);
    expect(padrao.acessorio).toBe('chapeu_pirata');

    const legado = extrairCamposLegados(padrao);
    expect(legado.corPeleId).toBe('pele_clara_pessego');
    expect(legado.corRoupa).toBe(padrao.corRoupa);
    expect(legado.corCalca).toBe(padrao.corCalca);
    expect(legado.acessorio).toBe('chapeu_pirata');
  });

  it('2. Suporte completo às 7 raças, anatomias específicas (Homem-Peixe, Sereiano, Mink, Ciborgue, Céu, Yokai) e 5 formatos corporais', () => {
    const racasEsperadas = [
      'humano',
      'homem_peixe',
      'sereiano',
      'habitante_do_ceu',
      'mink',
      'ciborgue',
      'tribo_yokai'
    ];
    expect(FORMATOS_CORPO_PERMITIDOS).toEqual(['padrao', 'robusto', 'esguio', 'agil', 'alongado']);

    for (const racaId of racasEsperadas) {
      const def = appearanceManager.raceResolver.obterDefinicaoRacial(racaId);
      expect(def.id).toBe(racaId);
      expect(def.rigId).toBeTruthy();
      expect(def.anatomia).toBeDefined();
      expect(def.proporcoes).toBeDefined();
      expect(appearanceManager.rigResolver.possuiRig(def.rigId)).toBe(true);

      const ap = appearanceManager.criarAparenciaPadrao(racaId);
      expect(validarEstruturaContrato(ap).valido).toBe(true);
    }

    // Verificações anatômicas dedicadas
    const anatPeixe = appearanceManager.raceResolver.obterAnatomiaDaRaca('homem_peixe');
    expect(anatPeixe.possuiNadadeiras).toBe(true);

    const anatSereiano = appearanceManager.raceResolver.obterAnatomiaDaRaca('sereiano');
    expect(anatSereiano.possuiCauda).toBe(true);
    expect(anatSereiano.possuiNadadeiras).toBe(true);

    const anatCiborgue = appearanceManager.raceResolver.obterAnatomiaDaRaca('ciborgue');
    expect(anatCiborgue.possuiComponentesMecanicos).toBe(true);

    const anatMink = appearanceManager.raceResolver.obterAnatomiaDaRaca('mink');
    expect(anatMink.possuiPelagem).toBe(true);
    expect(anatMink.possuiCauda).toBe(true);

    const anatCeu = appearanceManager.raceResolver.obterAnatomiaDaRaca('habitante_do_ceu');
    expect(anatCeu.possuiAsas).toBe(true);
  });

  it('3. Compatibilidade expandida: bloqueia conflitos de anatomia, cauda, asas, sockets, mãos livres e acessórios com motivos claros', () => {
    // 3a. Sereiano com cauda aquática ativa NÃO pode usar calça humanoide convencional
    const resCauda = appearanceManager.validator.validar('sereiano', {
      anatomia: { caudaAtiva: true },
      vestuario: { bottom: { id: 'bottom_calca_aventureiro', cor: '#1d4ed8' } }
    });
    expect(resCauda.valido).toBe(false);
    expect(resCauda.codigo).toBe('ANATOMIA_INCOMPATIVEL');
    expect(resCauda.erro).toContain('cauda_sereiana_ativa');

    // Mas Sereiano com cauda ativa PODE usar Saia Corsária flexível
    const resCaudaSaia = appearanceManager.validator.validar('sereiano', {
      anatomia: { caudaAtiva: true },
      vestuario: { bottom: { id: 'bottom_saia_corsaria', cor: '#991b1b' } }
    });
    expect(resCaudaSaia.valido).toBe(true);

    // 3b. Habitante do Céu (asas) conflita com mochila rígida nas costas
    const resAsas = appearanceManager.validator.validar('habitante_do_ceu', {
      acessoriosEEquipamentos: {
        backpack: { id: 'back_mochila_explorador', cor: '#78350f' }
      }
    });
    expect(resAsas.valido).toBe(false);
    expect(resAsas.codigo).toBe('ANATOMIA_INCOMPATIVEL');

    // 3c. Humano não atende requisito anatômico `possuiNadadeiras` do traje aquático exclusivo
    const resReqAnat = appearanceManager.validator.validar('humano', {
      vestimentas: {
        specialOutfit: { id: 'special_traje_mergulho_aquatico', cor: '#0891b2' }
      }
    });
    expect(resReqAnat.valido).toBe(false);
    expect(resReqAnat.erro).toContain('não é compatível');

    // 3d. Conflito entre óculos e visor cibernético
    const resVisor = appearanceManager.validator.validar('ciborgue', {
      rostoId: 'rosto_visor_ciborgue',
      acessoriosEEquipamentos: {
        eyewear: { id: 'eye_oculos_navegador', cor: '#f59e0b' }
      }
    });
    expect(resVisor.valido).toBe(false);
    expect(resVisor.codigo).toBe('CONFLITO_ENTRE_PECAS');

    // 3e. Conflito de mãos: arma de duas mãos com item na mão secundária
    const resMaos = appearanceManager.validator.validar('humano', {
      acessoriosEEquipamentos: {
        weapons: {
          maoPrincipal: { id: 'wpn_bastao_kairoseki', duasMaos: true },
          maoSecundaria: { id: 'wpn_escudo_kairoseki' }
        }
      }
    });
    expect(resMaos.valido).toBe(false);
    expect(resMaos.codigo).toBe('CONFLITO_MAOS_ARMA');

    // 3f. Colisão de socket: capa + mochila disputando o socket `costas` em Humano
    const resSocket = appearanceManager.validator.validar('humano', {
      vestimentas: { cape: { id: 'cape_manto_justica', cor: '#f8fafc' } },
      acessoriosEEquipamentos: { backpack: { id: 'back_mochila_explorador', cor: '#78350f' } }
    });
    expect(resSocket.valido).toBe(false);
    expect(['CONFLITO_ENTRE_PECAS', 'SOCKET_OCUPADO']).toContain(resSocket.codigo);
  });

  it('4. Camadas unificadas e ordenação direcional (ORDEM_CAMADAS_POR_DIRECAO) para baixo, cima, esquerda e direita', () => {
    // Responsabilidades explícitas documentam distinção entre body e skin e todas as 19 camadas
    expect(ORDEM_CAMADAS_MODULARES).toHaveLength(19);
    for (const camada of ORDEM_CAMADAS_MODULARES) {
      expect(typeof RESPONSABILIDADES_CAMADAS[camada]).toBe('string');
      expect(RESPONSABILIDADES_CAMADAS[camada].length).toBeGreaterThan(10);
    }

    for (const dir of DIRECOES_PERSONAGEM) {
      expect(Array.isArray(ORDEM_CAMADAS_POR_DIRECAO[dir])).toBe(true);
    }

    const apCompleta = appearanceManager.construirAparencia('humano', {
      corPeleId: 'pele_bronzeada',
      cabeloId: 'cabelo_espetado',
      vestimentas: {
        cape: { id: 'cape_manto_justica', cor: '#991b1b' },
        outerwear: { id: 'outer_sobretudo_capitao', cor: '#0f172a' }
      },
      acessoriosEEquipamentos: {
        weapons: {
          maoPrincipal: { id: 'wpn_espada_cutelo' },
          maoSecundaria: { id: 'wpn_escudo_kairoseki' }
        }
      }
    });

    // Em `baixo`: backGear (capa) fica ATRÁS de body; weaponFront fica À FRENTE de body; olhos visíveis
    const baixo = appearanceManager.obterCamadasPorDirecao(apCompleta, 'baixo').map((c) => c.camada);
    expect(baixo.indexOf('backGear')).toBeLessThan(baixo.indexOf('body'));
    expect(baixo.indexOf('weaponFront')).toBeGreaterThan(baixo.indexOf('body'));
    expect(baixo).toContain('eyes');

    // Em `cima` (costas): weaponFront fica ATRÁS de body; backGear (capa) fica SOBRE as costas; rosto é omitido
    const cima = appearanceManager.obterCamadasPorDirecao(apCompleta, 'cima').map((c) => c.camada);
    expect(cima.indexOf('weaponFront')).toBeLessThan(cima.indexOf('body'));
    expect(cima.indexOf('backGear')).toBeGreaterThan(cima.indexOf('outerwear'));
    expect(cima).not.toContain('eyes');
    expect(cima).not.toContain('expression');

    // Capa e sobretudo carregam metadados de segmentos para composição frente/costas
    const camadaCapa = apCompleta.composicaoCamadas.mapaCamadasModular.backGear;
    expect(camadaCapa.segmentos).toEqual(['gola_frente', 'manto_costas']);

    // Lista legada de 10 camadas continua preservada
    expect(apCompleta.composicaoCamadas.camadas.map((c) => c.camada)).toEqual(
      ORDEM_CAMADAS_PERSONAGEM.filter((c) => c !== 'racialFeatures')
    );
  });

  it('5. Validação de rigs e âncoras (character_rig_anchors.json): 64x64 padrão, rigs alternativos e offsets por direção/frame', () => {
    const rigResolver = new CharacterRigResolver();
    const auditRigs = rigResolver.validarTodosRigs();
    expect(auditRigs.valido).toBe(true);
    expect(auditRigs.erros).toEqual([]);
    expect(auditRigs.totalRigs).toBeGreaterThanOrEqual(9);

    const padrao = rigResolver.obterPadraoInicial();
    expect(padrao.quadroReferencia).toEqual({ largura: 64, altura: 64 });
    expect(padrao.linhaPesPx).toBe(56);
    expect(padrao.ancoraFisica).toEqual({ x: 0.5, y: 0.875 });

    // Rig maior (chefe_gigante 96x96) e alongado (64x72) coexistem com o padrão 64x64
    expect(rigResolver.obterRig('chefe_gigante').quadro).toEqual({ largura: 96, altura: 96 });
    expect(rigResolver.obterRig('aquatico_sereiano').quadro).toEqual({ largura: 64, altura: 72 });

    // Todas as 15 âncoras obrigatórias resolvem com offsets por direção e frame de caminhada
    for (const ponto of PONTOS_ANCORA_OBRIGATORIOS) {
      const anc = rigResolver.resolverAncora({ rigId: 'humanoide_padrao', ponto, direcao: 'baixo', animacao: 'idle', frameIndex: 0 });
      expect(anc).not.toBeNull();
    }

    const cabecaIdle = rigResolver.resolverAncora({ rigId: 'humanoide_padrao', ponto: 'cabeca', direcao: 'baixo', animacao: 'walk', frameIndex: 0 });
    const cabecaPasso = rigResolver.resolverAncora({ rigId: 'humanoide_padrao', ponto: 'cabeca', direcao: 'baixo', animacao: 'walk', frameIndex: 1 });
    expect(cabecaPasso.y).toBe(cabecaIdle.y - 1);

    const armaEsq = rigResolver.resolverAncora({ rigId: 'humanoide_padrao', ponto: 'arma', direcao: 'esquerda', animacao: 'idle', frameIndex: 0 });
    const armaDir = rigResolver.resolverAncora({ rigId: 'humanoide_padrao', ponto: 'arma', direcao: 'direita', animacao: 'idle', frameIndex: 0 });
    expect(armaEsq.x).toBeLessThan(armaDir.x);
  });

  it('6. Validação do manifesto de peças (character_parts_manifest.json): diferencia planejado/disponível/ausente e não referencia PNGs inexistentes', () => {
    const manifestVal = new CharacterPartsManifestValidator();
    const res = manifestVal.validarManifesto(manifestVal.manifesto, {
      verificarExistenciaArquivo: (caminho) => existsSync(resolve(process.cwd(), 'public', caminho))
    });

    expect(res.valido).toBe(true);
    expect(res.erros).toEqual([]);
    expect(res.totalPecas).toBeGreaterThanOrEqual(50);
    expect(res.contagemPorStatus.planejado).toBe(res.totalPecas);
    expect(res.contagemPorStatus.disponivel).toBe(0);

    // Nenhuma entrada planejada tem caminho ativo preenchido (não quebra carregamento)
    for (const peca of manifestVal.listarTodas()) {
      expect(peca.statusDisponibilidade).toBe(STATUS_DISPONIBILIDADE_ASSET.PLANEJADO);
      expect(peca.caminho).toBeNull();
      expect(typeof peca.caminhoPrevisto).toBe('string');
    }

    // Rejeita corretamente um manifesto corrompido que marque PNG inexistente como 'disponivel'
    const resInvalido = manifestVal.validarManifesto(
      {
        pecas: [
          {
            ...manifestVal.listarTodas()[0],
            statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
            caminho: 'assets/sprites/characters/bodies/nao_existe.png'
          }
        ]
      },
      { verificarExistenciaArquivo: () => false }
    );
    expect(resInvalido.valido).toBe(false);
    expect(resInvalido.erros[0]).toContain('Arquivo físico ausente');
  });

  it('7. Migração determinística e idempotente de saves v2, v3, v4 e v5 sem duplicar equipamentos/acessórios e preservando dados desconhecidos', () => {
    expect(VERSAO_SCHEMA_SAVE).toBe(5);

    const criarStorage = () => {
      const mapa = new Map();
      const mock = {
        getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
        setItem: (k, v) => mapa.set(k, String(v)),
        removeItem: (k) => mapa.delete(k)
      };
      return { mock, service: new StorageService(new EventBus(), CHAVE_SAVE_PADRAO, mock) };
    };

    // Save v2 legado mínimo com campos desconhecidos extras
    const s2 = criarStorage();
    s2.mock.setItem(
      'lendas_novo_mundo_save_v2',
      JSON.stringify({
        jogador: {
          nome: 'Pirata V2',
          nivel: 3,
          equipamentos: { arma: { id: 'espada_cutelo', nome: 'Cutelo' }, armadura: null, acessorio: null },
          aparencia: {
            corPele: '#e0ac69',
            corCabelo: '#0f172a',
            corRoupa: '#2563eb',
            corCalca: '#78350f',
            acessorio: 'bandana',
            campoCustomLegado: 'preservar_v2'
          }
        }
      })
    );
    const load2 = s2.service.carregar();
    expect(load2.jogador.aparencia.versaoContrato).toBe(VERSAO_CONTRATO_APARENCIA);
    expect(load2.jogador.aparencia.corPeleId).toBe('pele_bronzeada');
    expect(load2.jogador.aparencia.corRoupa).toBe('#2563eb');
    expect(load2.jogador.aparencia.acessorio).toBe('bandana');
    expect(load2.jogador.aparencia.camposExtrasPreservados.campoCustomLegado).toBe('preservar_v2');
    expect(load2.jogador.equipamentos.arma.id).toBe('espada_cutelo');

    // Save v3 e v4
    const migV3 = migrarDadosDoSave(
      { jogador: { nome: 'Pirata V3', raca: { id: 'mink' }, aparencia: { corPele: '#ea580c', corRoupa: '#dc2626', corCalca: '#1e293b', acessorio: '' } } },
      3
    );
    expect(migV3.jogador.aparencia.anatomia.racaId).toBe('mink');
    expect(migV3.jogador.aparencia.anatomia.rigId).toBe('humanoide_mink');
    expect(migV3.jogador.aparencia.acessorio).toBe('');

    const migV4 = migrarDadosDoSave(
      { jogador: { nome: 'Pirata V4', raca: { id: 'homem_peixe' }, aparencia: { corPeleId: 'pele_azul_marinho', acessorio: 'chapeu_pirata' } } },
      4
    );
    expect(migV4.jogador.aparencia.anatomia.rigId).toBe('humanoide_robusto');
    expect(migV4.jogador.aparencia.acessoriosEEquipamentos.headgear.id).toBe('acc_chapeu_palha');

    // Idempotência em v5: re-migrar o resultado já migrado gera objeto exatamente igual
    const reMigrado = migrarDadosDoSave(structuredClone(migV4), 5);
    expect(reMigrado.jogador.aparencia).toEqual(migV4.jogador.aparencia);
    expect(reMigrado.jogador.equipamentos).toEqual(migV4.jogador.equipamentos);
  });

  it('8. Compatibilidade de APIs públicas: gerarSpritesheetPersonagem e DataLoaderService permanecem íntegros', async () => {
    const cache = await new DataLoaderService(new EventBus()).carregarTodos();
    expect(cache.characterRigAnchors.versao).toBe(1);
    expect(cache.characterPartsManifest.versao).toBe(1);

    // Verifica assinatura e execução de ProceduralTextureFactory.gerarSpritesheetPersonagem com o novo contrato v2
    const framesAdicionados = [];
    const texturas = new Set();
    const sceneMock = {
      textures: {
        exists: (k) => texturas.has(k),
        addCanvas: (k) => {
          texturas.add(k);
          return { add: (idx) => framesAdicionados.push(idx) };
        }
      }
    };
    const factory = new ProceduralTextureFactory(sceneMock, cache.sprites, appearanceManager);
    const apV2 = appearanceManager.criarAparenciaPadrao('habitante_do_ceu');

    const chave = factory.gerarSpritesheetPersonagem('teste_api_v2', apV2, 'habitante_do_ceu');
    expect(chave).toBe('teste_api_v2');
    expect(texturas.has('teste_api_v2')).toBe(true);
    expect(framesAdicionados).toHaveLength(12); // 4 direções x 3 frames preservado
  });
});
