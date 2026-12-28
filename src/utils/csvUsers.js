import { validateCompanyEmail } from './validation.js';

/**
 * Normalizes a CSV header name for flexible column matching.
 * @param {string} header
 * @returns {string}
 */
function normalizeHeader(header) {
  return String(header || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Parses RFC-4180 CSV text into an array of string rows, handling quoted fields,
 * embedded commas, escaped quotes (""), and CRLF/LF newlines.
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCsvText(text) {
  const cleanText = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i += 1) {
    const char = cleanText[i];
    const nextChar = cleanText[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentField += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentField += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && nextChar === '\n') {
        i += 1;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += char;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell !== '')) {
    rows.push(currentRow);
  }

  return rows;
}

const HEADER_ALIASES = {
  full_name: ['full_name', 'fullname', 'name', 'employee_name'],
  email: ['email', 'corporate_email', 'work_email', 'email_address', 'mail'],
  department: ['department', 'dept', 'team'],
  role: ['role', 'role_access_scope', 'access_scope', 'access_role'],
};

function findColumnIndex(normalizedHeaders, aliases) {
  for (const alias of aliases) {
    const idx = normalizedHeaders.indexOf(alias);
    if (idx !== -1) return idx;
  }
  return -1;
}

/**
 * Validates and normalizes an array of parsed/edited bulk user rows against existing directory users.
 * @param {Array<{rowNumber: number, full_name: string, email: string, department: string, role: string}>} rows
 * @param {Array<{email?: string}>} existingUsers
 */
export function revalidateBulkRows(rows, existingUsers = []) {
  const existingEmailSet = new Set(
    (existingUsers || [])
      .map((u) => (u.email || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const seenCsvEmails = new Set();

  return (rows || []).map((row, index) => {
    const rowNumber = row.rowNumber ?? index + 2;
    const fullName = String(row.full_name || '').trim();
    let email = String(row.email || '').trim().toLowerCase();
    if (email && !email.includes('@')) {
      email = `${email}@techygeekhub.com`;
    }
    const department = String(row.department || '').trim() || 'Engineering & IT';
    const rawRole = String(row.role || 'technical').trim().toLowerCase();

    let status = 'valid';
    let reason = '';
    let normalizedRole = 'technical';

    if (!fullName) {
      status = 'invalid';
      reason = 'Full Name is required.';
    } else {
      const emailErr = validateCompanyEmail(email);
      if (emailErr) {
        status = 'invalid';
        reason = emailErr;
      } else {
        const normalizedInputRole =
          rawRole === 'sales & marketing' || rawRole === 'sales and marketing' ? 'sales_marketing' : rawRole;
        if (
          normalizedInputRole &&
          normalizedInputRole !== 'technical' &&
          normalizedInputRole !== 'hr' &&
          normalizedInputRole !== 'admin' &&
          normalizedInputRole !== 'sales_marketing'
        ) {
          status = 'invalid';
          reason = `Invalid role "${rawRole}". Expected "technical", "sales_marketing", "hr", or "admin".`;
        } else {
          normalizedRole =
            normalizedInputRole === 'admin'
              ? 'admin'
              : normalizedInputRole === 'hr'
              ? 'hr'
              : normalizedInputRole === 'sales_marketing'
              ? 'sales_marketing'
              : 'technical';
          if (existingEmailSet.has(email)) {
            status = 'duplicate';
            reason = 'Already exists in directory.';
          } else if (seenCsvEmails.has(email)) {
            status = 'duplicate';
            reason = 'Duplicate email in CSV.';
          }
        }
      }
    }

    if (email) {
      seenCsvEmails.add(email);
    }

    return {
      rowNumber,
      full_name: fullName,
      email,
      department,
      role: normalizedRole,
      status,
      reason,
    };
  });
}

/**
 * Parses and validates CSV user rows against existing directory users.
 * Expected columns (matching Admin Portal): Full Name, Corporate Email, Department, Role
 * @param {string} csvText
 * @param {Array<{email?: string}>} existingUsers
 */
export function parseUsersCsv(csvText, existingUsers = []) {
  const rawRows = parseCsvText(csvText);
  if (rawRows.length < 2) {
    return {
      error: 'CSV must include a header row and at least one user row.',
      rows: [],
    };
  }

  const headers = rawRows[0].map(normalizeHeader);
  const nameIdx = findColumnIndex(headers, HEADER_ALIASES.full_name);
  const emailIdx = findColumnIndex(headers, HEADER_ALIASES.email);
  const deptIdx = findColumnIndex(headers, HEADER_ALIASES.department);
  const roleIdx = findColumnIndex(headers, HEADER_ALIASES.role);

  if (nameIdx === -1 || emailIdx === -1) {
    return {
      error: 'CSV is missing required columns: "Full Name" and "Corporate Email".',
      rows: [],
    };
  }

  const mappedRows = rawRows.slice(1).map((cols, index) => ({
    rowNumber: index + 2,
    full_name: (cols[nameIdx] || '').trim(),
    email: (cols[emailIdx] || '').trim().toLowerCase(),
    department: deptIdx !== -1 && cols[deptIdx] ? cols[deptIdx].trim() : 'Engineering & IT',
    role: roleIdx !== -1 && cols[roleIdx] ? cols[roleIdx].trim().toLowerCase() : 'technical',
  }));

  return { error: null, rows: revalidateBulkRows(mappedRows, existingUsers) };
}

export const SAMPLE_USERS_CSV = [
  'Full Name,Corporate Email,Department,Role',
  'Jane Doe,jane.doe@techygeekhub.com,Engineering & IT,technical',
  'John Smith,john.smith@techygeekhub.com,HR & Operations,admin',
].join('\n');
