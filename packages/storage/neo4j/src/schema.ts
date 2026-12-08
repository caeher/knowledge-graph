import {
  KG_COMMUNITY_LABEL,
  KG_DOCUMENT_LABEL,
  KG_GRAPH_META_LABEL,
  KG_NODE_LABEL,
  NODE_TEXT_INDEX,
} from './labels.js';

export const SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE CONSTRAINT kg_node_workspace_id IF NOT EXISTS
   FOR (n:${KG_NODE_LABEL}) REQUIRE (n.workspace, n.id) IS UNIQUE`,
  `CREATE CONSTRAINT kg_community_workspace_id IF NOT EXISTS
   FOR (c:${KG_COMMUNITY_LABEL}) REQUIRE (c.workspace, c.id) IS UNIQUE`,
  `CREATE CONSTRAINT kg_document_workspace_id IF NOT EXISTS
   FOR (d:${KG_DOCUMENT_LABEL}) REQUIRE (d.workspace, d.documentId) IS UNIQUE`,
  `CREATE CONSTRAINT kg_meta_workspace IF NOT EXISTS
   FOR (g:${KG_GRAPH_META_LABEL}) REQUIRE g.workspace IS UNIQUE`,
  `CREATE INDEX kg_node_workspace_type IF NOT EXISTS
   FOR (n:${KG_NODE_LABEL}) ON (n.workspace, n.type)`,
  `CREATE INDEX kg_node_workspace IF NOT EXISTS
   FOR (n:${KG_NODE_LABEL}) ON (n.workspace)`,
  `CREATE FULLTEXT INDEX ${NODE_TEXT_INDEX} IF NOT EXISTS
   FOR (n:${KG_NODE_LABEL}) ON EACH [n.label, n.content]`,
];

export async function initializeNeo4jSchema(
  run: (cypher: string) => Promise<unknown>,
): Promise<void> {
  for (const statement of SCHEMA_STATEMENTS) {
    await run(statement);
  }
}
