import type { UploadedDocument } from '@/lib/api-types';

const NOTES: Record<string, string> = {
  'Ada Lovelace': `Escribió en 1843 las notas sobre la [[Máquina analítica]], con un método para calcular los números de Bernoulli. Trabajó junto a [[Charles Babbage]] y su tutora fue Mary Somerville.

Su idea de que una máquina podía manipular símbolos, y no solo números, anticipó la [[Computación]].`,
  'Charles Babbage': `Diseñó en Londres la máquina diferencial y después la [[Máquina analítica]]. Mantuvo correspondencia con [[Ada Lovelace]] durante años.

Sus planos inspiraron a Howard Aiken, que construyó la Harvard Mark I.`,
  'Máquina analítica': `Propuesta por [[Charles Babbage]] en 1837. Separaba el almacén de la unidad de cálculo, como hacen los ordenadores con la [[Arquitectura de Von Neumann]].

Se programaba con tarjetas perforadas, una idea tomada del telar de Joseph Jacquard.`,
  'Alan Turing': `Definió en 1936 la [[Máquina de Turing]] y demostró los límites de la [[Computación]]. Durante la guerra trabajó en Bletchley Park con Gordon Welchman para descifrar los mensajes de Enigma.

En 1950 respondió a una objeción de [[Ada Lovelace]] en su artículo sobre inteligencia.`,
  'Máquina de Turing': `Modelo abstracto propuesto por [[Alan Turing]]. Es la referencia teórica de la [[Computación]] y equivale al cálculo lambda de Alonzo Church.`,
  Computación: `Estudia qué se puede calcular y con qué recursos. Nace de la [[Máquina de Turing]] y se materializa en la [[Arquitectura de Von Neumann]].`,
  'John von Neumann': `Describió en 1945 la [[Arquitectura de Von Neumann]] a partir del trabajo en la EDVAC con Presper Eckert y John Mauchly. Conoció a [[Alan Turing]] en Princeton.`,
  'Arquitectura de Von Neumann': `Guarda el programa y los datos en la misma memoria. La describió [[John von Neumann]] y sigue presente en casi todos los ordenadores.`,
  'Grace Hopper': `Programó la Harvard Mark I con Howard Aiken y creó el primer [[Compilador]]. Su trabajo dio lugar a [[COBOL]].`,
  Compilador: `Traduce un lenguaje a instrucciones de la máquina. [[Grace Hopper]] escribió el primero, A-0, en 1952. Más tarde John Backus dirigió el de [[FORTRAN]].`,
  COBOL: `Lenguaje para aplicaciones de gestión, basado en las ideas de [[Grace Hopper]]. Necesita un [[Compilador]].`,
  FORTRAN: `Lenguaje de cálculo científico creado en IBM por John Backus. Su [[Compilador]] convenció a quienes dudaban de los lenguajes de alto nivel.`,
};

/** Notas enlazadas sobre historia de la informática. No necesitan claves ni servicios. */
export function sampleDocuments(): UploadedDocument[] {
  return Object.entries(NOTES).map(([title, body]) => ({
    name: `${title}.md`,
    mimeType: 'text/markdown',
    content: `# ${title}\n\n${body}\n`,
  }));
}
