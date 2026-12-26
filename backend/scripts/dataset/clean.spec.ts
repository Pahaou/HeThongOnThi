import { cleanQuestion, formulasOk, splitInline, toMath, toPlain } from './clean';

describe('toPlain: LaTeX đơn giản → ký tự thường', () => {
  it('gạch chân, công thức hóa học, chỉ số trên', () => {
    expect(toPlain('\\underline{u}niform')).toBe('u\u0332niform');
    expect(toPlain('dung dịch ${NaOH}$')).toBe('dung dịch NaOH');
    expect(toPlain('${H_2SO_4}$ và H_{2}O')).toBe('H₂SO₄ và H₂O');
    expect(toPlain('10^{-3} m')).toBe('10⁻³ m');
    expect(toPlain('3,02.10^17 và 10^-34')).toBe('3,02.10¹⁷ và 10⁻³⁴');
    expect(toPlain('bộ NST $2 n=4$')).toBe('bộ NST 2 n=4');
    expect(toPlain('$\\mathrm{NaCl}$, cồn $70^{\\circ}$')).toBe('NaCl, cồn 70°');
    expect(toPlain('góc $\\omega$, $\\frac{1}{2}$, $\\frac{a+b}{2}$, $\\sqrt{3}$')).toBe(
      'góc ω, 1/2, (a+b)/2, √3',
    );
    expect(toPlain('$Na^{+}$ và $SO_4^{2-}$')).toBe('Na⁺ và SO₄²⁻');
    // Dạng phức tạp giữ nguyên để bị loại
    expect(toPlain('\\begin{enumerate}')).toBe('\\begin{enumerate}');
  });
});

describe('toMath: chuẩn hóa công thức về $...$', () => {
  it('gộp cú pháp $...$, $$...$$ và \\( \\) về một cặp $', () => {
    expect(toMath('Cho ${H_2O}$ và $$\\int_0^1 x\\,dx$$', false)).toBe(
      'Cho $H_2O$ và $\\int_0^1 x\\,dx$',
    );
    expect(toMath('Tính \\(\\vec{a}\\)', false)).toBe('Tính $\\vec{a}$');
  });

  it('môn Toán: mọi đoạn trong $ giữ là công thức', () => {
    expect(toMath('Hàm số $y=x^{3}$ và $ x=1 $', true)).toBe('Hàm số $y=x^{3}$ và $x=1$');
  });

  it('LaTeX viết trần giữa câu: chỉ bọc phần công thức', () => {
    expect(toMath('Cho \\int_{0}^{1}f\\left(x\\right)dx=2, khi đó', true)).toBe(
      'Cho $\\int_{0}^{1}f\\left(x\\right)dx=2$, khi đó',
    );
    expect(toMath('là\nA. \\frac{1}{2}\tB. 2\\sqrt{3}', true)).toBe('là\nA. $\\frac{1}{2}$\tB. $2\\sqrt{3}$');
    expect(toMath('log{a}+\\frac{1}{2}log{b}.', true)).toBe('$\\log{a}+\\frac{1}{2}\\log{b}$.');
  });

  it('danh sách thành gạch đầu dòng; tiền đô giữ nguyên', () => {
    expect(
      toMath('\\begin{itemize}\n\\item Bước $\\vec{a}$\n\\end{itemize}', false).trim(),
    ).toBe('- Bước $\\vec{a}$');
    const money = 'a $50 note and $20 million';
    expect(toMath(money, false)).toBe(money);
    expect(formulasOk(money)).toBe(true);
  });

  it('formulasOk: công thức KaTeX dựng được, ngoài $ không sót lệnh LaTeX', () => {
    expect(formulasOk('$\\frac{1}{2}$ và chữ')).toBe(true);
    expect(formulasOk('$\\frac{1}{$')).toBe(false);
    expect(formulasOk('$\\khongco{1}$')).toBe(false);
    expect(formulasOk('\\begin{tabular}{c}')).toBe(false);
    expect(formulasOk('sót $ lẻ')).toBe(false);
  });
});

describe('cleanQuestion', () => {
  it('môn Toán: phương án là công thức, giữ lời giải có công thức', () => {
    const r = cleanQuestion({
      ref: 'vnhsge:m',
      source: 'VNHSGE',
      subject: 'Mathematics',
      question: 'Câu 4) Tính $\\int_{0}^{1} x d x$\nA. $\\frac{1}{2}$.\nB. $1$.\nC. $2$.\nD. $3$.',
      answer: 'A',
      explanation: 'Ta có $\\frac{x^{2}}{2}$.\nChọn A',
    });
    expect(r.ok && r.value).toMatchObject({
      content: 'Tính $\\int_{0}^{1} x d x$',
      explanation: 'Ta có $\\frac{x^{2}}{2}$.\nĐáp án: $\\frac{1}{2}$.',
    });
    expect(r.ok && r.value.options[0].content).toBe('$\\frac{1}{2}$.');
  });

  it('nhắc hình vẽ mà không kèm ảnh thì bỏ', () => {
    expect(
      cleanQuestion({
        ref: 'x', source: 'VNHSGE', subject: 'Mathematics', answer: 'A',
        question: 'Đồ thị như hình vẽ bên\nA. 1\nB. 2\nC. 3\nD. 4',
      }),
    ).toMatchObject({ reason: 'Cần ảnh' });
  });

  const vnhsge = {
    ref: 'vnhsge:His_1_4',
    source: 'VNHSGE' as const,
    subject: 'History',
    question:
      'CÂU 4:Mâu thuẫn chủ yếu là giữa\nA. vô sản với tư sản.\nB. dân tộc Việt Nam với thực dân Pháp.\nC. vô sản với phản động.\nD. nông dân với địa chủ.',
    answer: 'B',
    explanation: 'Câu 4: Là mâu thuẫn dân tộc.\nChọn B',
  };

  it('VNHSGE: bỏ "Câu N:", tách phương án viết liền, giữ lời giải', () => {
    const r = cleanQuestion(vnhsge);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.content).toBe('Mâu thuẫn chủ yếu là giữa');
    expect(r.value.options.map((o) => o.content)).toEqual([
      'vô sản với tư sản.',
      'dân tộc Việt Nam với thực dân Pháp.',
      'vô sản với phản động.',
      'nông dân với địa chủ.',
    ]);
    expect(r.value.options.findIndex((o) => o.isCorrect)).toBe(1);
    expect(r.value.explanation).toBe(
      'Là mâu thuẫn dân tộc.\nĐáp án: dân tộc Việt Nam với thực dân Pháp.',
    );
  });

  it('lời giải: đổi dòng chọn chữ cái thành nội dung đáp án, còn nhắc chữ cái thì bỏ', () => {
    const exp = (explanation: string) => {
      const r = cleanQuestion({ ...vnhsge, explanation });
      return r.ok ? r.value.explanation : null;
    };
    const right = 'Đáp án: dân tộc Việt Nam với thực dân Pháp.';
    expect(exp('CHỌN D.')).toBe(right);
    expect(exp('Vì mâu thuẫn dân tộc.\nChọn đáp án B')).toBe(`Vì mâu thuẫn dân tộc.\n${right}`);
    expect(exp('Ý đúng.\nĐáp án cần chọn là: B')).toBe(`Ý đúng.\n${right}`);
    expect(exp('Đáp án A, B, C là ý nghĩa khác.\nChọn B')).toBe('');
    expect(exp('- Đáp án A loại vì sai thời gian.')).toBe('');
    expect(exp('Phương án C không đúng.\nCHỌN B')).toBe('');
    expect(exp('Mâu thuẫn dân tộc là chủ yếu.')).toBe('Mâu thuẫn dân tộc là chủ yếu.');
  });

  it('bỏ câu có phương án nhắc phương án khác bằng chữ cái', () => {
    const base = { ...vnhsge, explanation: '' };
    for (const d of ['Cả A và B.', 'A và C đúng.', 'Tất cả A, B, C.', 'Cả A & C']) {
      expect(
        cleanQuestion({ ...base, question: `Hỏi?\nA. x\nB. y\nC. z\nD. ${d}` }),
      ).toMatchObject({ reason: 'Phương án nhắc chữ cái' });
    }
    // Chữ cái là tên người trong thân câu thì giữ
    expect(
      cleanQuestion({ ...base, question: 'Anh A và chị B vi phạm?\nA. A, B.\nB. A.\nC. B.\nD. Không ai.' })
        .ok,
    ).toBe(true);
  });

  it('phương án cách nhau bằng tab trên cùng dòng', () => {
    expect(splitInline('Hỏi?\nA. 1\tB. 2\nC. 3\tD. 4')?.choices).toEqual(['1', '2', '3', '4']);
  });

  it('VMLU: bỏ tiền tố chữ cái; MMLU: đáp án là chỉ số', () => {
    const v = cleanQuestion({
      ref: 'vmlu:13-1',
      source: 'VMLU',
      subject: '13',
      question: 'Cổng HTTP?',
      choices: ['A. 80', 'B. 21'],
      answer: 'A',
    });
    expect(v.ok && v.value.options).toEqual([
      { content: '80', isCorrect: true },
      { content: '21', isCorrect: false },
    ]);
    const m = cleanQuestion({
      ref: 'mmlu:x/1',
      source: 'MMLU-VI',
      subject: 'computer_security',
      question: 'Q?',
      choices: ['a', 'b', 'c'],
      answer: 2,
    });
    expect(m.ok && m.value.options[2].isCorrect).toBe(true);
  });

  it('bỏ câu thiếu đáp án, cần ảnh, cần Atlat/biểu đồ, phương án trùng', () => {
    const base = { ...vnhsge };
    expect(cleanQuestion({ ...base, answer: '' })).toMatchObject({ reason: 'Không có đáp án' });
    expect(cleanQuestion({ ...base, imageRef: 'His_1/a.png' })).toMatchObject({ reason: 'Cần ảnh' });
    expect(
      cleanQuestion({ ...base, question: 'Căn cứ vào Atlat trang 4\nA. a\nB. b\nC. c\nD. d' }),
    ).toMatchObject({ reason: 'Cần Atlat hoặc biểu đồ' });
    expect(
      cleanQuestion({ ...base, question: 'Bảng \\begin{tabular} x \\end{tabular}\nA. a\nB. b\nC. c\nD. d' }).ok,
    ).toBe(true);
    expect(cleanQuestion({ ...base, question: 'Không có phương án' })).toMatchObject({
      reason: 'Không tách được phương án',
    });
    expect(
      cleanQuestion({ ...base, question: 'Hỏi\nA. a\nB. a\nC. c\nD. d' }),
    ).toMatchObject({ reason: 'Không qua luật phương án' });
  });
});
