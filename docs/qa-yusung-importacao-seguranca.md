# QA Yusung — log, correção e pentest defensivo

**Data** 2026-12-04 · **Resultado** reprovado em persistência da Hive e confidencialidade do relatório.

## Ambiente e escopo

A instância isolada foi iniciada por `C:\Users\monge\Desktop\foundry-teste.bat`, com dados em `D:\FoundryData-Test` e acesso de QA em `http://127.0.0.1:30001`. Mundo `qa-yusung-lf-2412`, Foundry **14.367**, Lumenn-Frame **0.3.0** e sistema `wod5e`. O teste de acesso usou sessões independentes de Gamemaster e Player.

O pacote de teste foi montado a partir das duas notas da Yusung e das respectivas imagens. A importação ocorreu no Inspector do módulo. O executável do Studio e a produção ficaram fora do escopo. Os seis arquivos do módulo examinados tinham os mesmos hashes na instalação de QA e no checkout local do Lumenn-Frame, cuja revisão Git era `892339a`.

## Log dos erros

### LF-QA-01 — A Hive some do Storyboard depois de recarregar

**Impacto alto para o fluxo de trabalho.** O Inspector informou **1 Hive, 2 salas, 2 cenas, 0 avisos e 0 falhas**. A Avenida de Acesso e o Ponto de Ônibus abriram com fundos de **1672 × 941**. Após recarregar, as duas cenas e o relatório continuaram no mundo. O Storyboard passou a mostrar apenas o grafo inicial vazio.

**Evidência.** A configuração de mundo `lumenn-frame.graphs` tem dois registros. Um guarda somente o Storyboard inicial. O outro guarda outro Storyboard inicial e a Hive Yusung com duas salas. O carregamento selecionou o primeiro. Os dois registros ainda existiam na reconferência.

**Ponto de investigação.** A inicialização em `_prepareContext` faz uma leitura seguida de criação assíncrona quando o grafo está vazio. A ferramenta registra `onChange` e `onClick` para abrir o Storyboard. A concorrência nesse caminho é uma hipótese. O QA ainda não isolou qual operação criou o segundo registro. [Abertura do Storyboard](../scripts/lumenn-frame.mjs#L22) · [Inicialização do grafo](../scripts/storyboard-app.mjs#L850) · [Leitura da configuração](../scripts/graph-store.mjs#L72)

### LF-QA-02 — O cliente de jogador recebe o texto do relatório

**Impacto alto para conteúdo reservado ao GM.** A conta Player não viu o relatório no diretório e não tinha permissão `LIMITED`. Ainda assim, o cliente autenticado recebeu o texto das **quatro páginas**, incluindo o resumo da importação. O módulo grava o relatório como Journal com `ownership.default = NONE`. No ambiente testado, essa configuração foi suficiente para a interface ocultar o documento. A documentação do Foundry descreve `visible` como visibilidade no diretório lateral. [Construção do Journal](../scripts/pack-import.mjs#L65) · [JournalEntry no Foundry v14](https://foundryvtt.com/api/v14/classes/foundry.documents.JournalEntry.html#visible)

**Superfície relacionada.** A mesma conta recebeu os dois registros de grafo e a Hive importada. Essa Hive de QA tinha duas salas e zero nós de nota. O planejador grava `gmNote` e outros textos de direção em nós de nota do grafo compartilhado. A presença desses campos no cliente para um pacote com notas privadas ainda precisa de confirmação com um marcador sintético. [Planejamento das notas](../scripts/pack-plan.mjs#L588) · [Escopo da configuração](../scripts/graph-store.mjs#L46)

## Guia de correção

### 1. Proteger relatório e notas do GM

1. Manter o relatório detalhado na sessão do GM, com opção de salvar um arquivo local fora dos diretórios servidos pelo Foundry. Se houver requisito de histórico centralizado, usar um serviço que autentique e autorize leitura como GM no servidor. Validar a entrega com um cliente Player independente antes de usar esse caminho com conteúdo real.
2. Caso seja necessário manter um Journal no mundo, gravar somente um resumo seguro gerado por uma lista explícita de campos, como contagens e códigos. Manter nomes reservados, caminhos de mídia, nomes de arquivos e mensagens detalhadas no relatório local.
3. Tirar dos grafos compartilhados o corpo das notas privadas e os demais campos classificados como restritos. Enquanto o armazenamento privado não estiver disponível, avisar o GM sobre os campos omitidos e preservar o arquivo original para recuperação. Revisar também título de nota, dados de diagnóstico e cópias de migração.
4. Inventariar relatórios e notas legados com acesso administrativo. Antes de remover conteúdo compartilhado, exportar uma cópia para armazenamento privado e conferir o acesso. Tratar a exposição histórica como possível e registrar a migração por mundo.

### 2. Gravar um único registro de grafo e recuperar mundos afetados

1. Em mundo descartável, medir quantas vezes a primeira abertura chama a inicialização. Registrar horário, origem da operação e quantidade de registros antes e depois, usando metadados sem conteúdo de campanha. Repetir com abertura rápida e dois GMs.
2. Reutilizar a instância do Storyboard e centralizar a criação inicial numa rotina idempotente. Serializar a inicialização no cliente. Para sessões distintas, usar uma autoridade de escrita por mundo e confirmar que ela cobre importação, inicialização e migração, além de reler o estado antes de gravar.
3. Na importação, verificar se as Hives ficaram na configuração canônica antes de anunciar sucesso. Em caso de divergência, indicar gravação inconsistente e informar quais cenas já existem para evitar duplicação numa nova tentativa.
4. Recuperar cópia de QA com backup e prévia dos conflitos. Preservar IDs de grafos, salas, portas e cenas. Para o mesmo ID com conteúdos divergentes, exigir resolução explícita. Validar referências e reconectar como GM antes de aplicar qualquer limpeza dos registros antigos.

## Pentest defensivo e regressão

| Controle | Execução | Resultado |
| --- | --- | --- |
| Descoberta do relatório no diretório | Player com login independente e página Journal aberta | **Passou na interface.** O relatório ficou oculto e `LIMITED` foi negado. |
| Confidencialidade do relatório | Inventário do documento de QA no cliente Player com coleta limitada a indicadores e contagem | **Falhou.** Quatro páginas tinham corpo disponível ao cliente. |
| Confidencialidade do grafo | Inventário dos registros de QA recebidos pelo mesmo papel | **Confirmado.** O jogador recebeu a Hive e duas salas. O pacote tinha zero nós de nota. |
| Restrição de importação por papel | Controle do editor ausente para Player em runtime e teste automatizado existente do serviço | **Passou nos dois checks.** O teste do serviço cobre a recusa antes de gravar. Uma tentativa de gravação em runtime ficou fora deste teste. |
| Persistência depois de reconectar | Recarregamento do GM e conferência dos registros e das cenas | **Falhou.** O grafo ativo perdeu a Hive. As duas cenas e o relatório persistiram. |

A suíte de importação, plano, relatório e esquema passou com **77 de 77 testes** no checkout local. O teste existente de Journal verifica a permissão configurada, o que deixa a entrega do texto ao cliente fora da sua cobertura. [Teste do relatório](../tests/pack-import.test.mjs#L67) · [Teste de autorização](../tests/pack-import.test.mjs#L247)

```powershell
node --test tests/pack-import.test.mjs tests/pack-plan.test.mjs tests/pack-report.test.mjs tests/pack-schema.test.mjs
```

### Critérios de aceite após a correção

- **Confidencialidade.** Usar marcadores sintéticos exclusivos em campos privados. Validar que o GM autorizado consegue ler o conteúdo e que o Player não recebe nenhum dos marcadores na carga inicial, em atualizações, após recarregar ou reconectar. Verificar Journal, configurações de mundo, grafo e respostas da integração que carreguem esses dados.
- **Persistência.** Num mundo novo, passar pela primeira abertura, pelo clique repetido e por duas sessões de GM. Depois da importação, deve existir um registro canônico e as duas salas devem continuar apontando para as duas cenas após recarregar e reiniciar o mundo.
- **Recuperação.** Rodar a migração duas vezes numa cópia de QA com duplicidade, com o mesmo resultado em ambas. Conferir a recuperação da Hive, os IDs e as referências, e testar a restauração do backup em outro mundo isolado.
- **Compatibilidade.** A evidência atual cobre 14.367. Repetir os gates em 13.350 antes de dar cobertura à faixa compatível declarada pelo módulo.

O mundo QA foi mantido como evidência. A correção, a migração e os testes de aceite ficam pendentes de implementação. Esta revisão não inclui auditoria geral do core Foundry, rede ou outros módulos.
