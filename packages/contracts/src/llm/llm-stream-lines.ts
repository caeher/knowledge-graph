/**
 * Líneas no vacías de una respuesta en streaming. Entrega también la última aunque no
 * termine en salto, y cancela la petición si el consumidor deja de leer.
 */
export async function* readStreamLines(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;
  try {
    while (!finished) {
      const { done, value } = await reader.read();
      finished = done;
      buffer += done
        ? decoder.decode()
        : decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = finished ? '' : lines.pop()!;
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed !== '') {
          yield trimmed;
        }
      }
    }
  } finally {
    if (!finished) {
      await reader.cancel().catch(() => undefined);
    }
    reader.releaseLock();
  }
}

/** Contenido JSON de los eventos `data:` de un flujo SSE, sin el cierre `[DONE]`. */
export async function* readSseData(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<string> {
  for await (const line of readStreamLines(body)) {
    if (!line.startsWith('data:')) {
      continue;
    }
    const payload = line.slice('data:'.length).trim();
    if (payload !== '' && payload !== '[DONE]') {
      yield payload;
    }
  }
}
