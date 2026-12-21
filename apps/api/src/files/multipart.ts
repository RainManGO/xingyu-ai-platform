export interface MultipartPart {
  name: string | null;
  filename: string | null;
  contentType: string | null;
  data: Buffer;
}

/** 最小 multipart/form-data 解析器（文件上传用；不引入新依赖）。 */
export function parseMultipart(body: Buffer, contentType: string): MultipartPart[] {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const boundary = match?.[1] ?? match?.[2];
  if (!boundary) throw new Error('missing multipart boundary');
  const delimiter = Buffer.from(`--${boundary}`, 'latin1');
  const crlf = Buffer.from('\r\n', 'latin1');
  const separator = Buffer.from('\r\n\r\n', 'latin1');
  const crlfDelimiter = Buffer.concat([crlf, delimiter]);

  const parts: MultipartPart[] = [];
  let pos = body.indexOf(delimiter);
  if (pos < 0) throw new Error('invalid multipart body');
  pos += delimiter.length;

  for (;;) {
    if (body[pos] === 0x2d && body[pos + 1] === 0x2d) break;
    if (body[pos] === 0x0d && body[pos + 1] === 0x0a) pos += 2;
    else throw new Error('invalid multipart delimiter');

    const headerEnd = body.indexOf(separator, pos);
    if (headerEnd < 0) throw new Error('invalid multipart headers');
    const headerText = body.subarray(pos, headerEnd).toString('utf8');
    const dataStart = headerEnd + separator.length;
    const next = body.indexOf(crlfDelimiter, dataStart);
    if (next < 0) throw new Error('unterminated multipart part');
    const data = body.subarray(dataStart, next);

    const headers = new Map<string, string>();
    for (const line of headerText.split('\r\n')) {
      const idx = line.indexOf(':');
      if (idx > 0) headers.set(line.slice(0, idx).trim().toLowerCase(), line.slice(idx + 1).trim());
    }
    const disposition = headers.get('content-disposition') ?? '';
    const name = /name="([^"]*)"/i.exec(disposition)?.[1] ?? null;
    const filename = /filename="([^"]*)"/i.exec(disposition)?.[1] ?? null;
    const partContentType = headers.get('content-type') ?? null;
    parts.push({ name, filename, contentType: partContentType, data });

    pos = next + crlf.length + delimiter.length;
  }
  return parts;
}
