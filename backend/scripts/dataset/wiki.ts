/**
 * Bài đọc từ Wikipedia tiếng Việt qua API chính thức (action=query, prop=extracts,
 * explaintext). Chỉ định dạng lại (tiêu đề mục, rút gọn), không viết thêm nội dung.
 * Kết quả lưu cache trong scripts/data/raw/cache/wiki để build lại không cần mạng.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RAW } from './sources';

const API = 'https://vi.wikipedia.org/w/api.php';
// Wikipedia yêu cầu User-Agent mô tả; không kèm thông tin cá nhân
const UA = 'HTON-dataset-builder/1.0 (education project; offline cache)';
const CACHE = join(RAW, 'cache', 'wiki');
const MAX_CHARS = 5000;
const SKIP_SECTIONS =
  /^(Xem thêm|Tham khảo|Chú thích|Liên kết ngoài|Đọc thêm|Ghi chú|Thư mục|Nguồn|Tài liệu tham khảo)$/i;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface WikiLesson {
  title: string;
  url: string;
  content: string;
}

async function fetchExtract(title: string): Promise<{ title: string; text: string } | null> {
  const file = join(CACHE, `${encodeURIComponent(title)}.json`);
  if (existsSync(file)) {
    return JSON.parse(readFileSync(file, 'utf8')) as { title: string; text: string } | null;
  }
  const qs = new URLSearchParams({
    action: 'query',
    prop: 'extracts',
    explaintext: '1',
    exsectionformat: 'wiki',
    redirects: '1',
    titles: title,
    format: 'json',
    formatversion: '2',
  });
  let res: Response | undefined;
  for (let attempt = 0; attempt < 6; attempt++) {
    // Gọi chậm và thử lại khi bị giới hạn tốc độ (429), theo Retry-After nếu có
    await sleep(1500);
    res = await fetch(`${API}?${qs}`, { headers: { 'User-Agent': UA } });
    if (res.status !== 429) break;
    await sleep(Number(res.headers.get('retry-after') ?? 0) * 1000 || 5000 * (attempt + 1));
  }
  if (!res?.ok) throw new Error(`Wikipedia lỗi ${res?.status} với "${title}"`);
  const data = (await res.json()) as {
    query?: { pages?: { title: string; missing?: boolean; extract?: string }[] };
  };
  const page = data.query?.pages?.[0];
  const result = page && !page.missing && page.extract ? { title: page.title, text: page.extract } : null;
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, JSON.stringify(result));
  return result;
}

/** Đổi văn bản thuần của Wikipedia sang markdown gọn: tiêu đề mục, bỏ mục tham khảo, rút gọn */
export function toLessonMarkdown(text: string, maxChars = MAX_CHARS): string {
  const out: string[] = [];
  let skipping = false;
  let length = 0;
  for (const block of text.split(/\n{2,}|\n(?==)/)) {
    const line = block.trim();
    if (!line) continue;
    const heading = /^(={2,6})\s*(.+?)\s*\1$/.exec(line);
    if (heading) {
      skipping = SKIP_SECTIONS.test(heading[2]);
      if (!skipping) out.push(`${'#'.repeat(Math.min(heading[1].length, 4))} ${heading[2]}`);
      continue;
    }
    if (skipping) continue;
    if (length + line.length > maxChars && length > 0) break;
    out.push(line);
    length += line.length;
  }
  // Bỏ tiêu đề mục cuối nếu sau nó không còn đoạn nào
  while (out.length && /^#/.test(out[out.length - 1])) out.pop();
  return out.join('\n\n');
}

/** Bài đầu tiên tồn tại trong danh sách tên; không có thì null (bỏ bài) */
export async function wikiLesson(titles: string[]): Promise<WikiLesson | null> {
  for (const t of titles) {
    const page = await fetchExtract(t);
    if (!page || page.text.trim().length < 300) continue;
    const url = `https://vi.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`;
    const body = toLessonMarkdown(page.text);
    return {
      title: page.title,
      url,
      content:
        `${body}\n\n---\n*Nguồn: [${page.title}](${url}), Wikipedia tiếng Việt, ` +
        'giấy phép [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.vi). ' +
        'Nội dung được rút gọn, không chỉnh sửa ý.*',
    };
  }
  return null;
}
