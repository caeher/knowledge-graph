import { RdfSerializationError } from './errors.js';
import { tokenize, type RdfToken } from './lexer.js';
import { literal, namedNode, type RdfQuad, type RdfTerm } from './terms.js';
import {
  DEFAULT_GRAPH_IRI,
  RDF_NS,
  RDF_TYPE,
  XSD_BOOLEAN,
  XSD_DOUBLE,
  XSD_INTEGER,
  XSD_NS,
} from './vocab.js';

/**
 * Los nodos en blanco se tratan como un recurso más, con su etiqueta `_:x` como
 * identificador: el modelo sólo necesita distinguirlos dentro del documento.
 */
class RdfParser {
  readonly quads: RdfQuad[] = [];
  private readonly tokens: readonly RdfToken[];
  private readonly prefixes = new Map<string, string>();
  private base: string | undefined;
  private index = 0;
  private blanks = 0;

  constructor(
    text: string,
    private readonly graph: string,
  ) {
    this.tokens = tokenize(text);
  }

  parseTurtle(): RdfQuad[] {
    while (this.index < this.tokens.length) {
      if (!this.directive()) {
        const bare = this.isSymbol('[');
        const subject = this.resource();
        // `[ ... ] .` es una sentencia completa.
        if (!bare || !this.isSymbol('.')) {
          this.predicates(subject);
        }
        this.expect('.');
      }
    }
    return this.quads;
  }

  parseNQuads(): RdfQuad[] {
    while (this.index < this.tokens.length) {
      const subject = this.resource();
      const predicate = this.resource();
      const object = this.object();
      const graph = this.isSymbol('.') ? this.graph : this.resource();
      this.expect('.');
      this.quads.push({ subject, predicate, object, graph });
    }
    return this.quads;
  }

  private fail(): never {
    const token = this.tokens[this.index];
    throw new RdfSerializationError(
      token === undefined
        ? 'RDF document ends in the middle of a statement.'
        : `Unexpected RDF token: ${JSON.stringify(token)}`,
    );
  }

  private isSymbol(value: string): boolean {
    const token = this.tokens[this.index];
    return token?.kind === 'symbol' && token.value === value;
  }

  private accept(value: string): boolean {
    const matches = this.isSymbol(value);
    this.index += Number(matches);
    return matches;
  }

  private expect(value: string): void {
    if (!this.accept(value)) {
      this.fail();
    }
  }

  private directive(): boolean {
    const token = this.tokens[this.index];
    if (token?.kind !== 'word') {
      return false;
    }
    const name = token.value.toLowerCase();
    if (!['@prefix', 'prefix', '@base', 'base'].includes(name)) {
      return false;
    }
    this.index += 1;
    if (name.endsWith('prefix')) {
      const prefix = this.tokens[this.index];
      if (prefix?.kind !== 'prefixed' || prefix.local !== '') {
        this.fail();
      }
      this.index += 1;
      this.prefixes.set(prefix.prefix, this.resource());
    } else {
      this.base = this.resource();
    }
    if (name.startsWith('@')) {
      this.expect('.');
    }
    return true;
  }

  private resolve(iri: string): string {
    if (this.base === undefined || /^[a-z][a-z\d+.-]*:/i.test(iri)) {
      return iri;
    }
    return new URL(iri, this.base).href;
  }

  private newBlank(): string {
    this.blanks += 1;
    // El espacio evita coincidir con una etiqueta escrita en el documento.
    return `_: ${String(this.blanks)}`;
  }

  private add(subject: string, predicate: string, object: RdfTerm): void {
    this.quads.push({ subject, predicate, object, graph: this.graph });
  }

  private resource(): string {
    if (this.accept('[')) {
      const blank = this.newBlank();
      if (!this.isSymbol(']')) {
        this.predicates(blank);
      }
      this.expect(']');
      return blank;
    }
    if (this.accept('(')) {
      return this.collection();
    }
    const token = this.tokens[this.index];
    this.index += 1;
    switch (token?.kind) {
      case 'iri':
        return this.resolve(token.value);
      case 'blank':
        return token.value;
      case 'prefixed': {
        const namespace = this.prefixes.get(token.prefix);
        if (namespace !== undefined) {
          return namespace + token.local;
        }
        break;
      }
      default:
        break;
    }
    this.index -= 1;
    return this.fail();
  }

  private collection(): string {
    const items: RdfTerm[] = [];
    while (!this.accept(')')) {
      items.push(this.object());
    }
    let rest = `${RDF_NS}nil`;
    for (const item of items.reverse()) {
      const cell = this.newBlank();
      this.add(cell, `${RDF_NS}first`, item);
      this.add(cell, `${RDF_NS}rest`, namedNode(rest));
      rest = cell;
    }
    return rest;
  }

  private predicates(subject: string): void {
    do {
      const token = this.tokens[this.index];
      let predicate: string;
      if (token?.kind === 'word' && token.value === 'a') {
        this.index += 1;
        predicate = RDF_TYPE;
      } else {
        predicate = this.resource();
      }
      do {
        this.add(subject, predicate, this.object());
      } while (this.accept(','));
      // Se admiten `;` repetidos y uno final sin predicado.
      if (!this.accept(';')) {
        return;
      }
      while (this.accept(';'));
    } while (!this.isSymbol('.') && !this.isSymbol(']'));
  }

  private object(): RdfTerm {
    const token = this.tokens[this.index];
    if (token?.kind === 'number') {
      this.index += 1;
      const decimal = token.value.includes('.');
      const datatype = /e/i.test(token.value)
        ? XSD_DOUBLE
        : decimal
          ? `${XSD_NS}decimal`
          : XSD_INTEGER;
      return literal(token.value, datatype);
    }
    if (token?.kind === 'word' && /^(true|false)$/.test(token.value)) {
      this.index += 1;
      return literal(token.value, XSD_BOOLEAN);
    }
    if (token?.kind !== 'string') {
      return namedNode(this.resource());
    }
    this.index += 1;
    if (this.accept('^^')) {
      return literal(token.value, this.resource());
    }
    const language = this.tokens[this.index];
    if (language?.kind === 'word' && language.value.startsWith('@')) {
      this.index += 1;
      return literal(token.value, `${RDF_NS}langString`);
    }
    return literal(token.value);
  }
}

export function turtleToQuads(text: string, defaultGraph: string): RdfQuad[] {
  return new RdfParser(text, defaultGraph).parseTurtle();
}

export function nquadsToQuads(text: string): RdfQuad[] {
  return new RdfParser(text, DEFAULT_GRAPH_IRI).parseNQuads();
}
