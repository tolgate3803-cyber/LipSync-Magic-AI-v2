/**
 * 엑셀(.xlsx) 수식 → 계산된 값 일괄 변환기
 *
 * /api/download-excel 이 만드는 14시트 엑셀에는 SUM·SUMPRODUCT·ROUND·IF·IFERROR·
 * VLOOKUP 같은 수식이 500개 넘게 들어 있습니다. 수식 그대로 내보내면 손님이 파일을
 * 열어 수식·단가표·산출 근거를 그대로 복사해 다른 견적에 돌려쓸 수 있어, 내려받기
 * 직전에 서버에서 수식을 직접 계산해 **숫자·문자 결과값만** 남기고 수식은 모두 지웁니다.
 *
 * 지원 문법(현재 시트에서 쓰는 범위 전부):
 *  - 사칙연산 + - * / %, 괄호, 단항 부호
 *  - 비교연산 = <> > < >= <=
 *  - 셀 참조 A1, $A$1, 다른 시트 참조 '입력정보'!C11, 단가표!$A$3:$F$50
 *  - 문자열 "…" (""로 따옴표 이스케이프)
 *  - 함수: SUM, SUMPRODUCT, ROUND, MAX, IF, IFERROR, VLOOKUP
 */

export type ExcelCell = {
  t?: string;
  v?: any;
  f?: string;
  w?: string;
  [key: string]: any;
};

export type ExcelSheet = { [ref: string]: any };
export type ExcelWorkbook = {
  SheetNames: string[];
  Sheets: Record<string, ExcelSheet>;
};

type Prim = number | string | boolean | null;
type RangeValue = { __range: true; rows: Prim[][] };

class FormulaError extends Error {}

const isRange = (v: any): v is RangeValue => v && typeof v === "object" && v.__range === true;

const colLettersToNumber = (letters: string): number => {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
};

const splitCellRef = (raw: string): { sheet?: string; col: string; row: number } | null => {
  // '시트 이름'!C11 / 단가표!$A$3 형태
  let sheet: string | undefined;
  let ref = raw;
  const bang = raw.lastIndexOf("!");
  if (bang >= 0) {
    sheet = raw.slice(0, bang);
    if (sheet.startsWith("'") && sheet.endsWith("'")) sheet = sheet.slice(1, -1).replace(/''/g, "'");
    ref = raw.slice(bang + 1);
  }
  const m = ref.match(/^\$?([A-Za-z]{1,3})\$?([0-9]+)$/);
  if (!m) return null;
  return { sheet, col: m[1].toUpperCase(), row: parseInt(m[2], 10) };
};

const normalizeRef = (col: string, row: number): string => `${col.toUpperCase()}${row}`;

type Token =
  | { type: "num"; value: number }
  | { type: "str"; value: string }
  | { type: "ref"; value: string; sheet?: string; col?: string; row?: number }
  | { type: "ident"; value: string }
  | { type: "op"; value: string }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" }
  | { type: "colon" };

const tokenize = (formula: string): Token[] => {
  const tokens: Token[] = [];
  let i = 0;
  const s = formula;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    // 문자열 리터럴
    if (ch === '"') {
      let j = i + 1;
      let out = "";
      while (j < s.length) {
        if (s[j] === '"') {
          if (s[j + 1] === '"') {
            out += '"';
            j += 2;
            continue;
          }
          break;
        }
        out += s[j++];
      }
      if (j >= s.length) throw new FormulaError(`닫히지 않은 문자열: ${formula}`);
      tokens.push({ type: "str", value: out });
      i = j + 1;
      continue;
    }
    // '시트 이름'!A1 형태
    if (ch === "'") {
      let j = i + 1;
      let name = "";
      while (j < s.length) {
        if (s[j] === "'") {
          if (s[j + 1] === "'") {
            name += "'";
            j += 2;
            continue;
          }
          break;
        }
        name += s[j++];
      }
      if (s[j + 1] !== "!") throw new FormulaError(`잘못된 시트 참조: ${formula}`);
      j += 2;
      const rest = s.slice(j).match(/^\$?[A-Za-z]{1,3}\$?[0-9]+/);
      if (!rest) throw new FormulaError(`잘못된 셀 참조: ${formula}`);
      const parsed = splitCellRef(`${name}!${rest[0]}`)!;
      tokens.push({ type: "ref", value: `${name}!${rest[0]}`, sheet: parsed.sheet, col: parsed.col, row: parsed.row });
      i = j + rest[0].length;
      continue;
    }
    // 숫자
    const numMatch = s.slice(i).match(/^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?/);
    if (numMatch && /[0-9.]/.test(ch)) {
      tokens.push({ type: "num", value: parseFloat(numMatch[0]) });
      i += numMatch[0].length;
      continue;
    }
    // 시트!셀 (시트 이름에 한글·점 허용)
    const sheetRefMatch = s.slice(i).match(/^([A-Za-z_가-힣][A-Za-z0-9_.가-힣]*)!(\$?[A-Za-z]{1,3}\$?[0-9]+)/);
    if (sheetRefMatch) {
      const parsed = splitCellRef(`${sheetRefMatch[1]}!${sheetRefMatch[2]}`)!;
      tokens.push({ type: "ref", value: `${sheetRefMatch[1]}!${sheetRefMatch[2]}`, sheet: parsed.sheet, col: parsed.col, row: parsed.row });
      i += sheetRefMatch[0].length;
      continue;
    }
    // 셀 참조 / 함수명 / 식별자
    const wordMatch = s.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$.]*/);
    if (wordMatch) {
      const word = wordMatch[0];
      const bareRef = word.replace(/\$/g, "");
      if (/^[A-Za-z]{1,3}[0-9]+$/.test(bareRef)) {
        tokens.push({ type: "ref", value: word });
      } else {
        tokens.push({ type: "ident", value: word.toUpperCase() });
      }
      i += word.length;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i++;
      continue;
    }
    if (ch === ":") {
      tokens.push({ type: "colon" });
      i++;
      continue;
    }
    const two = s.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "<>") {
      tokens.push({ type: "op", value: two });
      i += 2;
      continue;
    }
    if ("+-*/%=<>".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    throw new FormulaError(`해석할 수 없는 문자 '${ch}': ${formula}`);
  }
  return tokens;
};

type Node =
  | { kind: "num"; value: number }
  | { kind: "str"; value: string }
  | { kind: "ref"; sheet?: string; col: string; row: number }
  | { kind: "range"; sheet?: string; col1: string; row1: number; col2: string; row2: number }
  | { kind: "unary"; op: string; arg: Node }
  | { kind: "percent"; arg: Node }
  | { kind: "binary"; op: string; left: Node; right: Node }
  | { kind: "call"; name: string; args: Node[] };

const parseFormula = (formula: string): Node => {
  const tokens = tokenize(formula.replace(/^=/, "").trim());
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const expect = (type: Token["type"]) => {
    const t = next();
    if (!t || t.type !== type) throw new FormulaError(`문법 오류(${type} 기대): ${formula}`);
    return t;
  };

  const parseComparison = (): Node => {
    let left = parseAdditive();
    while (peek()?.type === "op" && ["=", "<>", ">", "<", ">=", "<="].includes((peek() as any).value)) {
      const op = (next() as any).value as string;
      const right = parseAdditive();
      left = { kind: "binary", op, left, right };
    }
    return left;
  };

  const parseAdditive = (): Node => {
    let left = parseMultiplicative();
    while (peek()?.type === "op" && ["+", "-"].includes((peek() as any).value)) {
      const op = (next() as any).value as string;
      const right = parseMultiplicative();
      left = { kind: "binary", op, left, right };
    }
    return left;
  };

  const parseMultiplicative = (): Node => {
    let left = parseUnary();
    while (peek()?.type === "op" && ["*", "/"].includes((peek() as any).value)) {
      const op = (next() as any).value as string;
      const right = parseUnary();
      left = { kind: "binary", op, left, right };
    }
    return left;
  };

  const parseUnary = (): Node => {
    const t = peek();
    if (t?.type === "op" && (t.value === "-" || t.value === "+")) {
      next();
      return { kind: "unary", op: t.value, arg: parseUnary() };
    }
    return parsePostfix();
  };

  const parsePostfix = (): Node => {
    let node = parsePrimary();
    while (peek()?.type === "op" && (peek() as any).value === "%") {
      next();
      node = { kind: "percent", arg: node };
    }
    return node;
  };

  const parsePrimary = (): Node => {
    const t = next();
    if (!t) throw new FormulaError(`수식이 끝나지 않았습니다: ${formula}`);
    if (t.type === "num") return { kind: "num", value: t.value };
    if (t.type === "str") return { kind: "str", value: t.value };
    if (t.type === "lparen") {
      const node = parseComparison();
      expect("rparen");
      return node;
    }
    if (t.type === "ref") {
      const first = splitCellRef(t.value);
      if (!first) throw new FormulaError(`잘못된 셀 참조: ${t.value}`);
      if (peek()?.type === "colon") {
        next();
        const secondTok = expect("ref") as any;
        const second = splitCellRef(secondTok.value);
        if (!second) throw new FormulaError(`잘못된 범위 참조: ${formula}`);
        return {
          kind: "range",
          sheet: first.sheet ?? second.sheet,
          col1: first.col,
          row1: first.row,
          col2: second.col,
          row2: second.row,
        };
      }
      return { kind: "ref", sheet: first.sheet, col: first.col, row: first.row };
    }
    if (t.type === "ident") {
      if (peek()?.type === "lparen") {
        next();
        const args: Node[] = [];
        if (peek()?.type !== "rparen") {
          for (;;) {
            args.push(parseComparison());
            if (peek()?.type === "comma") {
              next();
              continue;
            }
            break;
          }
        }
        expect("rparen");
        return { kind: "call", name: t.value, args };
      }
      if (t.value === "TRUE") return { kind: "num", value: 1 };
      if (t.value === "FALSE") return { kind: "num", value: 0 };
      throw new FormulaError(`알 수 없는 이름 ${t.value}: ${formula}`);
    }
    throw new FormulaError(`예상치 못한 토큰: ${formula}`);
  };

  const ast = parseComparison();
  if (pos < tokens.length) throw new FormulaError(`남은 토큰이 있습니다: ${formula}`);
  return ast;
};

const astCache = new Map<string, Node>();
const getAst = (formula: string): Node => {
  let ast = astCache.get(formula);
  if (!ast) {
    ast = parseFormula(formula);
    astCache.set(formula, ast);
  }
  return ast;
};

/** 엑셀 ROUND: 0에서 먼 쪽(반올림)으로 자른다. */
export const excelRound = (value: number, digits: number): number => {
  if (!Number.isFinite(value)) return value;
  const factor = Math.pow(10, digits);
  const scaled = Math.abs(value) * factor;
  // 2.675*100 = 267.49999999999997 같은 부동소수 오차 보정
  const rounded = Math.floor(scaled + 0.5 + 1e-9) / factor;
  return value < 0 ? -rounded : rounded;
};

const toNumber = (v: Prim): number => {
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "string") {
    const cleaned = v.replace(/,/g, "").trim();
    if (cleaned !== "" && !isNaN(Number(cleaned))) return Number(cleaned);
  }
  throw new FormulaError(`숫자가 아닙니다: ${String(v)}`);
};

const toText = (v: Prim): string => (v === null || v === undefined ? "" : String(v));

const compareValues = (op: string, a: Prim, b: Prim): boolean => {
  if (op === "=") return typeof a === "number" && typeof b === "number" ? a === b : toText(a).trim() === toText(b).trim();
  if (op === "<>") return !compareValues("=", a, b);
  const na = typeof a === "number" ? a : Number(a);
  const nb = typeof b === "number" ? b : Number(b);
  if (!isNaN(na) && !isNaN(nb)) {
    if (op === ">") return na > nb;
    if (op === "<") return na < nb;
    if (op === ">=") return na >= nb;
    if (op === "<=") return na <= nb;
  }
  const sa = toText(a);
  const sb = toText(b);
  if (op === ">") return sa > sb;
  if (op === "<") return sa < sb;
  if (op === ">=") return sa >= sb;
  if (op === "<=") return sa <= sb;
  throw new FormulaError(`알 수 없는 비교 연산자: ${op}`);
};

/**
 * 워크북의 모든 수식 셀을 계산해 값만 남긴다.
 * 반환값: 변환한 수식 셀 개수와 시트별 개수.
 */
export const evaluateWorkbookFormulas = (
  workbook: ExcelWorkbook,
  options: { onError?: (sheet: string, ref: string, formula: string, error: unknown) => void } = {},
): { converted: number; bySheet: Record<string, number> } => {
  const bySheet: Record<string, number> = {};
  const memo = new Map<string, Prim>();
  const visiting = new Set<string>();

  const getRawCellValue = (sheetName: string, ref: string): Prim => {
    const ws = workbook.Sheets[sheetName];
    if (!ws) throw new FormulaError(`시트를 찾을 수 없습니다: ${sheetName}`);
    const cell = ws[ref] as ExcelCell | undefined;
    if (!cell) return 0;
    if (typeof cell.f === "string" && cell.f.length > 0) {
      const key = `${sheetName}!${ref}`;
      if (memo.has(key)) return memo.get(key)!;
      if (visiting.has(key)) throw new FormulaError(`순환 참조: ${key}`);
      visiting.add(key);
      try {
        const value = evalNode(getAst(cell.f), sheetName);
        if (isRange(value)) throw new FormulaError(`셀에 범위가 들어올 수 없습니다: ${key}`);
        memo.set(key, value as Prim);
        return value as Prim;
      } finally {
        visiting.delete(key);
      }
    }
    if (cell.v === undefined || cell.v === null) return 0;
    if (typeof cell.v === "number" || typeof cell.v === "string" || typeof cell.v === "boolean") return cell.v;
    return toText(cell.v);
  };

  const readRange = (sheetName: string, col1: string, row1: number, col2: string, row2: number): RangeValue => {
    const c1 = colLettersToNumber(col1);
    const c2 = colLettersToNumber(col2);
    const r1 = Math.min(row1, row2);
    const r2 = Math.max(row1, row2);
    const startCol = Math.min(c1, c2);
    const endCol = Math.max(c1, c2);
    const rows: Prim[][] = [];
    for (let r = r1; r <= r2; r++) {
      const row: Prim[] = [];
      for (let c = startCol; c <= endCol; c++) {
        let letters = "";
        let n = c;
        while (n > 0) {
          const rem = (n - 1) % 26;
          letters = String.fromCharCode(65 + rem) + letters;
          n = Math.floor((n - 1) / 26);
        }
        row.push(getRawCellValue(sheetName, normalizeRef(letters, r)));
      }
      rows.push(row);
    }
    return { __range: true, rows };
  };

  const evalCall = (name: string, args: Node[], sheetName: string): Prim | RangeValue => {
    const evalArg = (node: Node): Prim | RangeValue => {
      const v = evalNode(node, sheetName);
      return v;
    };
    const flattenNumbers = (value: Prim | RangeValue, out: number[]) => {
      if (isRange(value)) {
        for (const row of value.rows) {
          for (const cell of row) {
            if (typeof cell === "number") out.push(cell);
            else if (typeof cell === "boolean") out.push(cell ? 1 : 0);
            else if (typeof cell === "string" && cell.trim() !== "" && !isNaN(Number(cell.replace(/,/g, "")))) out.push(Number(cell.replace(/,/g, "")));
          }
        }
      } else if (typeof value === "number") {
        out.push(value);
      } else if (typeof value === "boolean") {
        out.push(value ? 1 : 0);
      } else if (typeof value === "string" && value.trim() !== "" && !isNaN(Number(value.replace(/,/g, "")))) {
        out.push(Number(value.replace(/,/g, "")));
      }
    };

    switch (name) {
      case "SUM": {
        const nums: number[] = [];
        for (const a of args) flattenNumbers(evalArg(a), nums);
        return nums.reduce((s, n) => s + n, 0);
      }
      case "SUMPRODUCT": {
        const arrays: number[][] = [];
        for (const a of args) {
          const v = evalArg(a);
          if (!isRange(v)) throw new FormulaError("SUMPRODUCT 인자는 범위여야 합니다");
          const flat: number[] = [];
          for (const row of v.rows) {
            for (const cell of row) {
              if (typeof cell === "number") flat.push(cell);
              else if (typeof cell === "boolean") flat.push(cell ? 1 : 0);
              else if (typeof cell === "string" && cell.trim() !== "" && !isNaN(Number(cell.replace(/,/g, "")))) flat.push(Number(cell.replace(/,/g, "")));
              else flat.push(0);
            }
          }
          arrays.push(flat);
        }
        if (arrays.length === 0) return 0;
        const length = arrays[0].length;
        for (const arr of arrays) if (arr.length !== length) throw new FormulaError("SUMPRODUCT 범위 크기가 다릅니다");
        let total = 0;
        for (let i = 0; i < length; i++) {
          let product = 1;
          for (const arr of arrays) product *= arr[i];
          total += product;
        }
        return total;
      }
      case "ROUND": {
        if (args.length < 1) throw new FormulaError("ROUND 인자 부족");
        const value = toNumber(evalArg(args[0]) as Prim);
        const digits = args.length > 1 ? Math.trunc(toNumber(evalArg(args[1]) as Prim)) : 0;
        return excelRound(value, digits);
      }
      case "MAX": {
        const nums: number[] = [];
        for (const a of args) flattenNumbers(evalArg(a), nums);
        return nums.length ? Math.max(...nums) : 0;
      }
      case "IF": {
        if (args.length < 2) throw new FormulaError("IF 인자 부족");
        const condVal = evalArg(args[0]);
        if (isRange(condVal)) throw new FormulaError("IF 조건에 범위는 안 됩니다");
        let truthy: boolean;
        if (typeof condVal === "number") truthy = condVal !== 0;
        else if (typeof condVal === "boolean") truthy = condVal;
        else truthy = condVal !== null && condVal !== undefined && String(condVal).trim() !== "" && String(condVal).toUpperCase() !== "FALSE";
        if (truthy) return evalArg(args[1]);
        return args.length >= 3 ? evalArg(args[2]) : 0;
      }
      case "IFERROR": {
        if (args.length < 2) throw new FormulaError("IFERROR 인자 부족");
        try {
          const v = evalArg(args[0]);
          if (typeof v === "number" && !Number.isFinite(v)) return evalArg(args[1]);
          return v;
        } catch (err) {
          if (err instanceof FormulaError) return evalArg(args[1]);
          throw err;
        }
      }
      case "VLOOKUP": {
        if (args.length < 3) throw new FormulaError("VLOOKUP 인자 부족");
        const key = evalArg(args[0]) as Prim;
        const table = evalArg(args[1]);
        const colIndex = Math.trunc(toNumber(evalArg(args[2]) as Prim));
        const approx = args.length >= 4 ? toNumber(evalArg(args[3]) as Prim) !== 0 : true;
        if (!isRange(table)) throw new FormulaError("VLOOKUP 범위 인자가 잘못되었습니다");
        if (colIndex < 1) throw new FormulaError("VLOOKUP 열 번호가 잘못되었습니다");
        const keyText = toText(key).trim().toLowerCase();
        for (const row of table.rows) {
          const first = toText(row[0]).trim().toLowerCase();
          if (first === keyText) {
            const found = row[colIndex - 1];
            return found === undefined || found === null ? 0 : found;
          }
          if (approx && typeof key === "number" && typeof row[0] === "number" && row[0] > key) break;
        }
        throw new FormulaError(`VLOOKUP 값을 찾지 못했습니다: ${toText(key)}`);
      }
      default:
        throw new FormulaError(`지원하지 않는 함수: ${name}`);
    }
  };

  const evalNode = (node: Node, sheetName: string): Prim | RangeValue => {
    switch (node.kind) {
      case "num":
        return node.value;
      case "str":
        return node.value;
      case "ref":
        return getRawCellValue(node.sheet ?? sheetName, normalizeRef(node.col, node.row));
      case "range":
        return readRange(node.sheet ?? sheetName, node.col1, node.row1, node.col2, node.row2);
      case "unary": {
        const v = toNumber(evalNode(node.arg, sheetName) as Prim);
        return node.op === "-" ? -v : v;
      }
      case "percent": {
        const v = toNumber(evalNode(node.arg, sheetName) as Prim);
        return v / 100;
      }
      case "binary": {
        const l = evalNode(node.left, sheetName);
        const r = evalNode(node.right, sheetName);
        if (isRange(l) || isRange(r)) throw new FormulaError("연산에 범위가 들어왔습니다");
        const op = node.op;
        if (["=", "<>", ">", "<", ">=", "<="].includes(op)) return compareValues(op, l, r) ? 1 : 0;
        const a = toNumber(l);
        const b = toNumber(r);
        if (op === "+") return a + b;
        if (op === "-") return a - b;
        if (op === "*") return a * b;
        if (op === "/") {
          if (b === 0) return 0; // #DIV/0! 대신 0 (빈 견적에서도 파일이 깨지지 않게)
          return a / b;
        }
        throw new FormulaError(`알 수 없는 연산자: ${op}`);
      }
      case "call":
        return evalCall(node.name, node.args, sheetName);
      default:
        throw new FormulaError("알 수 없는 수식 노드");
    }
  };

  let converted = 0;
  for (const sheetName of workbook.SheetNames) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;
    const refs = Object.keys(ws).filter((ref) => !ref.startsWith("!"));
    let count = 0;
    for (const ref of refs) {
      const cell = ws[ref] as ExcelCell | undefined;
      if (!cell || typeof cell.f !== "string" || cell.f.length === 0) continue;
      const formula = cell.f;
      try {
        const value = getRawCellValue(sheetName, ref);
        if (isRange(value)) throw new FormulaError("수식 결과가 범위입니다");
        if (typeof value === "number") {
          cell.t = "n";
          cell.v = Object.is(value, -0) ? 0 : value;
        } else if (typeof value === "boolean") {
          cell.t = "b";
          cell.v = value;
        } else {
          cell.t = "s";
          cell.v = value === null || value === undefined ? "" : String(value);
        }
        delete cell.f;
        count++;
        converted++;
      } catch (err) {
        if (options.onError) options.onError(sheetName, ref, formula, err);
        else throw err;
      }
    }
    bySheet[sheetName] = count;
  }
  return { converted, bySheet };
};
