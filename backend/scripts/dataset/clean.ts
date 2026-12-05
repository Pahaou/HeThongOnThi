/**
 * Làm sạch một câu hỏi thô thành dạng chuẩn. Hàm thuần, không đọc file,
 * để unit test được (clean.spec.ts). Luật phương án dùng lại question-rules.ts.
 */
import { validateOptions } from '../../src/questions/question-rules';

/** Một câu đã đọc từ nguồn, chưa làm sạch */
export interface RawQuestion {
  /** Mã câu gốc, vd. "vnhsge:His_1_4", "vmlu:13-0001", "mmlu:computer_security/test/5" */
  ref: string;
  source: 'VMLU' | 'MMLU-VI' | 'VNHSGE';
  /** Môn trong nguồn: mã VMLU, tên MMLU, thư mục VNHSGE */
  subject: string;
  question: string;
  /** Phương án đã tách sẵn (VMLU, MMLU); VNHSGE để trống, tách từ question */
  choices?: string[];
  /** Chữ cái A-F, hoặc chỉ số 0-based */
  answer: string | number | null | undefined;
  explanation?: string;
  imageRef?: string;
  /** Câu thuộc một đề thật theo năm (VNHSGE eval/test), vd. "Đề minh họa 2023" */
  exam?: string;
}

export interface CleanQuestion {
  ref: string;
  source: RawQuestion['source'];
  subject: string;
  content: string;
  options: { content: string; isCorrect: boolean }[];
  explanation: string;
  exam?: string;
}

export type DropReason =
  | 'Không có đáp án'
  | 'Cần ảnh'
  | 'Cần Atlat hoặc biểu đồ'
  | 'Có LaTeX'
  | 'Không tách được phương án'
  | 'Không qua luật phương án'
  | 'Phương án nhắc chữ cái';

export type CleanResult =
  | { ok: true; value: CleanQuestion }
  | { ok: false; reason: DropReason };

// Công thức kiểu LaTeX còn sót lại sau khi đã đổi các dạng đơn giản sang Unicode
export const LATEX =
  /\$|\\\(|\\\[|\\[a-zA-Z]+|\^\{|_\{|\^-?\d|[A-Za-z)]_\d/;
const IMAGE_TEXT = /<img|!\[[^\]]*\]\(|\.(png|jpe?g|gif|svg|webp)\b|\\includegraphics/i;
// Câu phải nhìn Atlat hoặc biểu đồ in kèm mới làm được
const NEEDS_FIGURE = /Atlat|Cho biểu đồ|Theo biểu đồ|Biểu đồ trên|biểu đồ sau/i;
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
// Phương án nhắc phương án khác bằng chữ cái ("Cả A và B", "A, C đúng"): sai khi đảo phương án
const OPTION_LETTER_REF =
  /(?<![\p{L}\p{N}])([A-F])\s*(?:,|và|hoặc|and|or|&)\s*(?!\1)[A-F](?![\p{L}\p{N}])|(?:[Cc]ả|[Tt]ất cả|[Bb]oth|[Aa]ll of)\s+[A-F](?![\p{L}\p{N}])/u;
// Thân câu dùng chữ cái làm tên (anh B, công ty C...): khi đó chữ cái trong phương án là tên, không phải phương án
const NAMED_LETTER = /(?<![\p{L}\p{N}])[B-F](?![\p{L}\p{N}])/u;
// Dòng cuối lời giải chỉ chữ cái đáp án: "Chọn B", "CHỌN D.", "Chọn đáp án A", "Đáp án cần chọn là: C"
const ANSWER_LINE =
  /^\s*(?:chọn(?:\s+đáp\s+án)?|đáp\s+án(?:\s+cần\s+chọn\s+là)?)\s*:?\s*[A-F]\s*\.?\s*$/iu;
// Lời giải còn nhắc phương án bằng chữ cái ("đáp án A", "phương án B", "A, B, C là...")
const EXPLANATION_LETTER_REF =
  /(?:[Đđ]áp án|ĐÁP ÁN|[Pp]hương án|PHƯƠNG ÁN|[Cc]họn|CHỌN|[Cc]âu|CÂU)\s*:?\s*[A-D](?![\p{L}\p{N}])|(?<![\p{L}\p{N}])([A-D])\s*(?:,|và|hoặc)\s*(?!\1)[A-D](?![\p{L}\p{N}])/u;

const SUB: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '(': '₍', ')': '₎',
};
const SUP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '(': '⁽', ')': '⁾',
};
const mapAll = (s: string, table: Record<string, string>) =>
  [...s].every((c) => table[c]) ? [...s].map((c) => table[c]).join('') : null;

/**
 * Đổi các dạng LaTeX đơn giản sang ký tự thường để hiển thị không cần bộ dựng
 * công thức: \underline{x} → x̲, ${NaOH}$ → NaOH, H_{2}O → H₂O, 10^{-3} → 10⁻³,
 * \omega → ω, 70^{\circ} → 70°, \frac{1}{2} → 1/2, \sqrt{3} → √3.
 * Dạng phức tạp (môi trường, phân số lồng nhau...) giữ nguyên để bước sau bỏ câu.
 */
export function toPlain(text: string): string {
  let s = text.replace(/\\underline\{([^{}]*)\}/g, (_, x: string) =>
    [...x].map((c) => c + '̲').join(''),
  );
  s = s.replace(/\\(?:mathrm|text|mathbf|textbf|operatorname)\{([^{}]*)\}/g, '$1');
  s = s.replace(/\^\{?\\circ\}?/g, '°');
  s = s.replace(/\\([a-zA-Z]+)(?![a-zA-Z])/g, (m, name: string) => SYMBOLS[name] ?? m);
  s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, (_, a: string, b: string) => `${wrap(a)}/${wrap(b)}`);
  s = s.replace(/\\sqrt\{([^{}]+)\}/g, (_, a: string) => `√${wrap(a)}`);
  s = s.replace(/_\{([0-9+\-()]+)\}|_([0-9])/g, (m, a?: string, b?: string) =>
    mapAll(a ?? b ?? '', SUB) ?? m,
  );
  s = s.replace(/\^\{([0-9+\-()]+)\}|\^([0-9])/g, (m, a?: string, b?: string) =>
    mapAll(a ?? b ?? '', SUP) ?? m,
  );
  // Bóc $...$ khi bên trong đã thành chữ thường (không còn lệnh LaTeX)
  s = s.replace(/\$([^$\\]*?)\$/g, (_, x: string) => x.replace(/[{}]/g, ''));
  // Ngoặc nhọn bọc chữ thường còn sót, vd. {NaOH}; còn lệnh LaTeX thì để nguyên cho bước sau bỏ câu
  if (/\\[a-zA-Z]/.test(s)) return s;
  return s.replace(/\{([^{}\\]*)\}/g, '$1');
}

// Biểu thức nhiều ký tự trong phân số/căn thì bọc ngoặc: \frac{a+b}{2} → (a+b)/2
const wrap = (x: string) => (/^[\w.,]+$/u.test(x.trim()) ? x.trim() : `(${x.trim()})`);

const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', varepsilon: 'ε',
  eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν', pi: 'π', rho: 'ρ', sigma: 'σ',
  tau: 'τ', phi: 'φ', varphi: 'φ', omega: 'ω', Omega: 'Ω',
  times: '×', cdot: '·', div: '÷', pm: '±', le: '≤', leq: '≤', ge: '≥', geq: '≥',
  ne: '≠', neq: '≠', approx: '≈', rightarrow: '→', to: '→', leftarrow: '←',
  Rightarrow: '⇒', Leftrightarrow: '⇔', rightleftharpoons: '⇌', infty: '∞',
  ldots: '…', dots: '…',
};

/** "Câu 4: ..." / "CÂU 12:..." ở đầu câu hỏi hoặc lời giải */
const stripNumber = (s: string) => s.replace(/^\s*c[âa]u\s*\d+\s*[:.]\s*/i, '');
// "A. ", "B) " ở đầu phương án
const stripLetter = (s: string) => s.replace(/^\s*[A-F]\s*[.)]\s*/, '');

/** Tách thân câu và 4 phương án A-D viết liền trong nội dung (dạng VNHSGE) */
export function splitInline(text: string): { stem: string; choices: string[] } | null {
  const m =
    /^([\s\S]*?)(?:^|\n|\t)[ \t]*A\.[ \t]*([\s\S]*?)(?:\n|\t)[ \t]*B\.[ \t]*([\s\S]*?)(?:\n|\t)[ \t]*C\.[ \t]*([\s\S]*?)(?:\n|\t)[ \t]*D\.[ \t]*([\s\S]*?)\s*$/.exec(
      text,
    );
  if (!m) return null;
  const choices = m.slice(2, 6).map((c) => c.replace(/\s+$/, '').trim());
  if (choices.some((c) => !c)) return null;
  return { stem: m[1].trim(), choices };
}

export function cleanQuestion(raw: RawQuestion): CleanResult {
  const fail = (reason: DropReason): CleanResult => ({ ok: false, reason });
  const letter =
    typeof raw.answer === 'number'
      ? LETTERS[raw.answer]
      : String(raw.answer ?? '').trim().toUpperCase();
  if (!letter || !LETTERS.includes(letter)) return fail('Không có đáp án');
  if (raw.imageRef?.trim() || IMAGE_TEXT.test(raw.question)) return fail('Cần ảnh');
  if (NEEDS_FIGURE.test(raw.question)) return fail('Cần Atlat hoặc biểu đồ');

  const question = stripNumber(toPlain(raw.question));
  let stem: string;
  let choices: string[];
  if (raw.choices?.length) {
    stem = question.trim();
    choices = raw.choices.map((c) => stripLetter(toPlain(c)).trim());
  } else {
    const split = splitInline(question);
    if (!split) return fail('Không tách được phương án');
    ({ stem, choices } = split);
  }
  if ([stem, ...choices].some((t) => LATEX.test(t))) return fail('Có LaTeX');

  if (choices.some((c) => OPTION_LETTER_REF.test(c)) && !NAMED_LETTER.test(stem)) {
    return fail('Phương án nhắc chữ cái');
  }

  const correct = LETTERS.indexOf(letter);
  if (correct >= choices.length) return fail('Không có đáp án');
  const options = choices.map((content, i) => ({ content, isCorrect: i === correct }));
  if (!stem || validateOptions('SINGLE', options) !== null) {
    return fail('Không qua luật phương án');
  }
  const explanation = raw.explanation
    ? explain(stripNumber(toPlain(raw.explanation)).trim(), choices[correct])
    : '';
  return {
    ok: true,
    value: {
      ref: raw.ref,
      source: raw.source,
      subject: raw.subject,
      content: stem,
      options,
      explanation,
      exam: raw.exam,
    },
  };
}

/**
 * Lời giải chỉ lấy từ nguồn. Phương án bị đảo khi ôn/thi nên dòng cuối "Chọn B"
 * đổi thành "Đáp án: <nội dung phương án đúng>"; còn nhắc chữ cái chỗ khác thì bỏ lời giải.
 * Còn công thức cũng bỏ lời giải, giữ câu (tính năng AI giải thích sẽ lo).
 */
function explain(text: string, correct: string): string {
  const lines = text.split('\n');
  const answerLine = ANSWER_LINE.test(lines[lines.length - 1]) ? lines.pop() : undefined;
  const body = lines.join('\n').trim();
  if (LATEX.test(body) || EXPLANATION_LETTER_REF.test(body)) return '';
  return answerLine === undefined ? body : [body, `Đáp án: ${correct}`].filter(Boolean).join('\n');
}
