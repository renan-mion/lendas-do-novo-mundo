# REGRAS PERMANENTES — LENDAS DO NOVO MUNDO

## 1. Preservação do projeto
- Nunca remover funcionalidades existentes sem autorização.
- Nunca substituir sistemas completos quando uma correção localizada for suficiente.
- Preservar compatibilidade com desktop e Android/Capacitor.
- Não modificar assets originais desnecessariamente.
- Não sobrescrever alterações anteriores sem verificar seu propósito.

## 2. Arquitetura
- Respeitar a arquitetura modular existente.
- Utilizar JavaScript ES Modules.
- Evitar arquivos excessivamente grandes.
- Não duplicar sistemas já existentes.
- Investigar dependências antes de modificar interfaces entre módulos.
- Manter separação entre lógica, dados, apresentação e assets.

## 3. Assets
- Preservar dimensões, transparência, nomenclaturas e convenções estabelecidas.
- Não converter pixel art com interpolação inadequada.
- Não gerar variações desnecessárias de assets.
- Respeitar os sistemas existentes de rigs, âncoras, corpos e roupas modulares.

## 4. Desenvolvimento
- Auditar antes de implementar.
- Planejar antes de modificar.
- Identificar os arquivos afetados.
- Dividir implementações grandes em tarefas menores.
- Não alterar módulos compartilhados simultaneamente sem coordenação.
- Evitar alterações fora do escopo solicitado.

## 5. Testes
- Criar testes para funcionalidades novas.
- Executar os testes relevantes após cada implementação.
- Executar a suíte completa antes de concluir uma etapa.
- Verificar o build.
- Realizar testes visuais quando aplicável.
- Investigar regressões, não apenas corrigir o teste que falhou.

## 6. Segurança
- Utilizar Git para registrar alterações.
- Não excluir arquivos ou diretórios sem aprovação.
- Não executar operações destrutivas sem aprovação.
- Não alterar configurações críticas sem justificar.
- Não instalar ou atualizar dependências sem necessidade demonstrada.

## 7. Conclusão das tarefas
Uma tarefa só pode ser considerada concluída quando:
- Todos os requisitos foram implementados.
- Os testes relevantes foram executados.
- O build foi validado quando aplicável.
- As regressões foram investigadas.
- Os arquivos alterados foram documentados.
- As limitações restantes foram informadas.

## 8. Comunicação
Sempre apresentar:
- O que foi implementado.
- Quais arquivos foram alterados.
- Quais testes foram executados.
- Resultados dos testes.
- Problemas encontrados.
- Riscos restantes.

Não declarar sucesso sem evidências.
