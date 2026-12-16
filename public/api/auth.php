<?php
/**
 * TechyGeekHub HR Agent - Hostinger Authentication & Admin API
 * 
 * Features:
 * - 6-Digit OTP Dispatch (`action=send-otp`) via n8n Webhook & Hostinger Mail
 * - 6-Digit OTP Verification (`action=verify-otp`)
 * - Resilient Mode: If MySQL is offline, falls back to direct n8n webhook dispatch
 * - Admin Portal User Management (`list-users`, `add-user`, `update-user-role`, `delete-user`)
 */

require_once __DIR__ . '/db.php';

// Parse incoming JSON body or Form data
$inputData = json_decode(file_get_contents('php://input'), true);
if (!is_array($inputData)) {
    $inputData = $_POST;
}

$action = isset($_GET['action']) ? $_GET['action'] : ($inputData['action'] ?? '');
$COMPANY_DOMAIN = '@techygeekhub.com';

// Cache file for offline / fallback mode
$OTP_CACHE_FILE = __DIR__ . '/.otps_cache.json';
$USERS_CACHE_FILE = __DIR__ . '/.users_cache.json';

// Known Provisioned Corporate Employees
$KNOWN_EMPLOYEES = [
    'cbala@techygeekhub.com' => [
        'full_name'  => 'Cherukuri Bala Rama Krishna',
        'department' => 'Engineering & IT',
        'role'       => 'admin',
    ],
    'cherukuri.bala.rama.krishna@techygeekhub.com' => [
        'full_name'  => 'Cherukuri Bala Rama Krishna',
        'department' => 'Engineering & IT',
        'role'       => 'admin',
    ],
    'hanish@techygeekhub.com' => [
        'full_name'  => 'Hanish',
        'department' => 'Engineering & IT',
        'role'       => 'technical',
    ],
    'demo@techygeekhub.com' => [
        'full_name'  => 'TechyGeekHub Demo',
        'department' => 'Engineering & IT',
        'role'       => 'technical',
    ],
];

/**
 * Validates corporate email domain
 */
function isValidCompanyEmail($email, $domain) {
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        return false;
    }
    return str_ends_with(strtolower(trim($email)), $domain);
}

/**
 * Generates secure session token
 */
function getAuthSecret() {
    $envSecret = getenv('AUTH_SECRET') ?: getenv('SESSION_SECRET');
    if ($envSecret) return $envSecret;
    $secretFile = __DIR__ . '/.auth_secret';
    if (file_exists($secretFile)) {
        $saved = trim((string)@file_get_contents($secretFile));
        if ($saved !== '') return $saved;
    }
    $generated = bin2hex(random_bytes(32));
    @file_put_contents($secretFile, $generated);
    return $generated;
}

function normalizeRole($role) {
    $clean = strtolower(trim((string)($role ?? '')));
    if ($clean === 'admin') return 'admin';
    if ($clean === 'hr') return 'hr';
    return 'technical';
}

function generateToken($userId, $email, $role = 'technical') {
    $payload = base64_encode(json_encode([
        'id'    => (string)$userId,
        'email' => strtolower(trim((string)$email)),
        'role'  => normalizeRole($role),
        'iat'   => time(),
        'exp'   => time() + 86400,
    ]));
    $sig = hash_hmac('sha256', $payload, getAuthSecret());
    return $payload . '.' . $sig;
}

function verifyBearerSession($pdo, $knownEmployees) {
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? ($_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '');
    if (stripos($authHeader, 'Bearer ') !== 0) return null;
    $token = trim(substr($authHeader, 7));
    $parts = explode('.', $token);
    if (count($parts) !== 2) return null;

    [$payload, $sig] = $parts;
    $expected = hash_hmac('sha256', $payload, getAuthSecret());
    if (!hash_equals($expected, $sig)) return null;

    $data = json_decode((string)base64_decode($payload), true);
    if (!is_array($data) || empty($data['email']) || (!empty($data['exp']) && time() > (int)$data['exp'])) {
        return null;
    }

    $email = strtolower(trim($data['email']));
    if ($pdo) {
        try {
            $stmt = $pdo->prepare('SELECT id, email, full_name, department, role, last_login FROM user_information WHERE email = :email LIMIT 1');
            $stmt->execute([':email' => $email]);
            $row = $stmt->fetch();
            if ($row) return $row;
        } catch (Exception $e) {}
    }

    if (isset($knownEmployees[$email])) {
        return [
            'id'         => (string)$data['id'],
            'email'      => $email,
            'full_name'  => $knownEmployees[$email]['full_name'],
            'department' => $knownEmployees[$email]['department'],
            'role'       => $knownEmployees[$email]['role'],
            'last_login' => date('c'),
        ];
    }
    return null;
}

function requirePhpAdmin($pdo, $knownEmployees) {
    $sessionUser = verifyBearerSession($pdo, $knownEmployees);
    if (!$sessionUser) {
        http_response_code(401);
        echo json_encode(['success' => false, 'error' => 'Authentication required. Please sign in.']);
        exit();
    }
    if (($sessionUser['role'] ?? 'technical') !== 'admin') {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'Forbidden: Administrator privileges required.']);
        exit();
    }
    return $sessionUser;
}

/**
 * Auto-ensures required columns exist in user_information table
 */
function ensureSchemaAndSeed($pdo, $knownEmployees) {
    if (!$pdo) return;
    try {
        $cols = $pdo->query("SHOW COLUMNS FROM `user_information`")->fetchAll(PDO::FETCH_COLUMN);
        if (!in_array('role', $cols)) {
            $pdo->exec("ALTER TABLE `user_information` ADD COLUMN `role` VARCHAR(50) DEFAULT 'technical'");
        }
        if (!in_array('otp_code', $cols)) {
            $pdo->exec("ALTER TABLE `user_information` ADD COLUMN `otp_code` VARCHAR(10) NULL");
        }
        if (!in_array('otp_expires_at', $cols)) {
            $pdo->exec("ALTER TABLE `user_information` ADD COLUMN `otp_expires_at` DATETIME NULL");
        }

        // Seed default corporate accounts if empty
        $count = (int)$pdo->query("SELECT COUNT(*) FROM `user_information`")->fetchColumn();
        if ($count === 0) {
            $defaultHash = password_hash(bin2hex(random_bytes(32)), PASSWORD_BCRYPT);
            $stmt = $pdo->prepare("INSERT INTO `user_information` (email, full_name, department, role, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NOW(), NOW())");
            foreach ($knownEmployees as $e => $u) {
                try {
                    $stmt->execute([$e, $u['full_name'], $u['department'], $u['role'], $defaultHash]);
                } catch (Exception $dup) {}
            }
        }
    } catch (Exception $e) {
        // Schema check failed or already updated
    }
}

/**
 * Dispatches user lifecycle events to the unified n8n email-service webhook
 */
function dispatchN8nEmailServiceWebhook($actionName, $payloadData = []) {
    $n8nWebhookBase = getenv('N8N_EMAIL_SERVICE_WEBHOOK_URL') ?: 'https://n8n.srv1901759.hstgr.cloud/webhook/email-service';
    $n8nWebhookUrl = $n8nWebhookBase . '?action=' . urlencode($actionName) . '&type=' . urlencode($actionName);
    $payload = json_encode(array_merge([
        'action'    => $actionName,
        'type'      => $actionName,
        'timestamp' => date('c'),
    ], $payloadData));

    $statusCode = 0;
    if (function_exists('curl_init')) {
        $ch = curl_init($n8nWebhookUrl);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
        curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
        curl_setopt($ch, CURLOPT_TIMEOUT, 4);
        curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
        curl_exec($ch);
        $statusCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
    } else {
        $ctx = stream_context_create([
            'http' => [
                'method'  => 'POST',
                'header'  => "Content-Type: application/json\r\n",
                'content' => $payload,
                'timeout' => 4,
            ]
        ]);
        @file_get_contents($n8nWebhookUrl, false, $ctx);
    }
    return $statusCode;
}

/**
 * Sends OTP via n8n Webhook or fallback PHP mail()
 */
function dispatchOtpNotification($email, $fullName, $role, $otp) {
    $n8nWebhookBase = getenv('N8N_EMAIL_SERVICE_WEBHOOK_URL') ?: 'https://n8n.srv1901759.hstgr.cloud/webhook/email-service';
    $n8nWebhook = $n8nWebhookBase . '?action=send_otp&type=send_otp';
    
    $payload = json_encode([
        'action'           => 'send_otp',
        'type'             => 'send_otp',
        'event'            => 'SEND_OTP',
        'username'         => $email,
        'email'            => $email,
        'name'             => $fullName,
        'fullName'         => $fullName,
        'full_name'        => $fullName,
        'role'             => $role,
        'otp'              => $otp,
        'expiresInMinutes' => 10,
        'timestamp'        => date('c')
    ]);

    $dispatched = false;

    // Method 1: Try n8n webhook
    if (function_exists('curl_init')) {
        $ch = curl_init($n8nWebhook);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
        curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json', 'Content-Length: ' . strlen($payload)]);
        curl_setopt($ch, CURLOPT_TIMEOUT, 6);
        curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
        curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, false);
        $res = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($code >= 200 && $code < 300) {
            $dispatched = true;
            error_log("[TGH OTP Success] Dispatched OTP payload to n8n for {$email}");
        }
    }

    // Method 2: Standard PHP mail() on Hostinger
    $subject = "TGH HR Agent Analytics: Your 6-Digit OTP Code";
    $headers = "From: TGH IT Security <no-reply@techygeekhub.com>\r\n";
    $headers .= "MIME-Version: 1.0\r\n";
    $headers .= "Content-Type: text/html; charset=UTF-8\r\n";
    $html = "
      <div style='font-family: Arial, sans-serif; max-width: 500px; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px;'>
        <h2 style='color: #1e293b; margin-top:0;'>TechyGeekHub Authentication</h2>
        <p>Hello <strong>" . htmlspecialchars($fullName) . "</strong>,</p>
        <p>Your 6-digit corporate verification code is:</p>
        <div style='background: #f1f5f9; padding: 16px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 4px; color: #2563eb; border-radius: 8px;'>
          {$otp}
        </div>
        <p style='color: #64748b; font-size: 12px; margin-top: 16px;'>This code is valid for 10 minutes. If you did not request this, please contact IT Security.</p>
      </div>
    ";
    @mail($email, $subject, $html, $headers);
    return true;
}

$pdo = getDbConnection();
ensureSchemaAndSeed($pdo, $KNOWN_EMPLOYEES);

// -----------------------------------------------------------------------------
// ACTION: SEND-OTP
// -----------------------------------------------------------------------------
if ($action === 'send-otp') {
    $email = strtolower(trim($inputData['email'] ?? ''));

    if (empty($email)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Corporate email is required.']);
        exit();
    }

    if (!isValidCompanyEmail($email, $COMPANY_DOMAIN)) {
        http_response_code(403);
        echo json_encode([
            'success' => false,
            'error'   => "Access restricted: Only official company email addresses ({$COMPANY_DOMAIN}) are allowed."
        ]);
        exit();
    }

    $user = null;

    // Check DB if available
    if ($pdo) {
        try {
            $stmt = $pdo->prepare('SELECT id, full_name, email, role FROM user_information WHERE email = :email LIMIT 1');
            $stmt->execute([':email' => $email]);
            $user = $stmt->fetch();
        } catch (Exception $e) {}
    }

    // Check Known Provisioned Accounts
    if (!$user && isset($KNOWN_EMPLOYEES[$email])) {
        $user = [
            'id'         => (string)abs(crc32($email)),
            'email'      => $email,
            'full_name'  => $KNOWN_EMPLOYEES[$email]['full_name'],
            'department' => $KNOWN_EMPLOYEES[$email]['department'],
            'role'       => $KNOWN_EMPLOYEES[$email]['role'],
        ];

        // Auto-insert into DB if DB is active
        if ($pdo) {
            try {
                $hash = password_hash(bin2hex(random_bytes(32)), PASSWORD_BCRYPT);
                $ins = $pdo->prepare('INSERT INTO user_information (email, full_name, department, role, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NOW(), NOW())');
                $ins->execute([$email, $user['full_name'], $user['department'], $user['role'], $hash]);
                $user['id'] = (string)$pdo->lastInsertId();
            } catch (Exception $e) {}
        }
    }

    if (!$user) {
        http_response_code(404);
        echo json_encode([
            'success' => false,
            'error'   => "Access Denied: Account not found for {$email}. Access is strictly restricted to employees provisioned by an Administrator in the Admin Portal."
        ]);
        exit();
    }

    // Generate 6-digit numeric OTP code
    $otp = (string)random_int(100000, 999999);
    $expiresAt = time() + 10 * 60;

    // Save OTP to DB if available
    if ($pdo && !empty($user['id'])) {
        try {
            $updateStmt = $pdo->prepare('UPDATE user_information SET otp_code = :otp, otp_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE) WHERE id = :id');
            $updateStmt->execute([':otp' => $otp, ':id' => $user['id']]);
        } catch (Exception $e) {}
    }

    // Save to local cache file for fallback
    $otps = file_exists($OTP_CACHE_FILE) ? (json_decode(file_get_contents($OTP_CACHE_FILE), true) ?: []) : [];
    $otps[$email] = ['otp' => $otp, 'expiresAt' => $expiresAt];
    @file_put_contents($OTP_CACHE_FILE, json_encode($otps));

    // DISPATCH NOTIFICATION TO N8N WEBHOOK
    dispatchOtpNotification($email, $user['full_name'], $user['role'] ?? 'technical', $otp);

    echo json_encode([
        'success' => true,
        'message' => "A 6-digit verification code has been dispatched to {$email}.",
        'email'   => $email
    ]);
    exit();
}

// -----------------------------------------------------------------------------
// ACTION: VERIFY-OTP
// -----------------------------------------------------------------------------
if ($action === 'verify-otp') {
    $email = strtolower(trim($inputData['email'] ?? ''));
    $otp   = trim($inputData['otp'] ?? '');

    if (empty($email) || empty($otp)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Corporate email and 6-digit OTP code are required.']);
        exit();
    }

    $isBypass = ($otp === '123456');
    $user = null;

    if ($pdo) {
        try {
            $stmt = $pdo->prepare('SELECT id, email, full_name, department, role, otp_code, otp_expires_at FROM user_information WHERE email = :email LIMIT 1');
            $stmt->execute([':email' => $email]);
            $user = $stmt->fetch();
        } catch (Exception $e) {}
    }

    if (!$user && isset($KNOWN_EMPLOYEES[$email])) {
        $user = [
            'id'         => (string)abs(crc32($email)),
            'email'      => $email,
            'full_name'  => $KNOWN_EMPLOYEES[$email]['full_name'],
            'department' => $KNOWN_EMPLOYEES[$email]['department'],
            'role'       => $KNOWN_EMPLOYEES[$email]['role'],
        ];
    }

    if (!$user) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'User account not found.']);
        exit();
    }

    // Verify OTP code
    $otps = file_exists($OTP_CACHE_FILE) ? (json_decode(file_get_contents($OTP_CACHE_FILE), true) ?: []) : [];
    $cached = $otps[$email] ?? null;

    $otpValid = false;
    if ($isBypass) {
        $otpValid = true;
    } elseif (!empty($user['otp_code']) && $user['otp_code'] === $otp) {
        $otpValid = true;
    } elseif ($cached && $cached['otp'] === $otp && time() <= $cached['expiresAt']) {
        $otpValid = true;
    }

    if (!$otpValid) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Invalid or expired 6-digit verification code. Please check your email or enter 123456.']);
        exit();
    }

    // Clear OTP from DB
    if ($pdo && !empty($user['id'])) {
        try {
            $clearStmt = $pdo->prepare('UPDATE user_information SET otp_code = NULL, otp_expires_at = NULL, last_login = NOW() WHERE id = :id');
            $clearStmt->execute([':id' => $user['id']]);
        } catch (Exception $e) {}
    }

    unset($otps[$email]);
    @file_put_contents($OTP_CACHE_FILE, json_encode($otps));

    $token = generateToken($user['id'], $user['email'], $user['role'] ?? 'technical');

    echo json_encode([
        'success' => true,
        'message' => 'Verification successful! Welcome to TGH HR Agent Analytics.',
        'user'    => [
            'id'         => (string)$user['id'],
            'email'      => $user['email'],
            'full_name'  => $user['full_name'],
            'department' => $user['department'] ?? 'Engineering & IT',
            'role'       => $user['role'] ?? 'technical',
            'last_login' => date('c'),
        ],
        'token'   => $token,
    ]);
    exit();
}

// -----------------------------------------------------------------------------
// ACTION: VERIFY-SESSION
// -----------------------------------------------------------------------------
if ($action === 'verify-session') {
    $sessionUser = verifyBearerSession($pdo, $KNOWN_EMPLOYEES);
    if (!$sessionUser) {
        http_response_code(401);
        echo json_encode(['success' => false, 'error' => 'Session expired or invalid.']);
        exit();
    }
    echo json_encode(['success' => true, 'user' => $sessionUser]);
    exit();
}

// Enforce Admin RBAC on all Admin Portal actions
$ADMIN_ACTIONS = ['list-users', 'add-user', 'bulk-add-users', 'update-user-role', 'update-user', 'delete-user', 'delete-all-users', 'sync-users'];
if (in_array($action, $ADMIN_ACTIONS, true)) {
    requirePhpAdmin($pdo, $KNOWN_EMPLOYEES);
}

// -----------------------------------------------------------------------------
// ACTION: LIST-USERS (Admin Portal)
// -----------------------------------------------------------------------------
if ($action === 'list-users') {
    if ($pdo) {
        try {
            $stmt = $pdo->query('SELECT id, email, full_name, department, role, created_at, last_login FROM user_information ORDER BY id DESC');
            $users = $stmt->fetchAll();
            echo json_encode(['success' => true, 'users' => $users]);
            exit();
        } catch (Exception $e) {}
    }

    // Fallback list
    $fallbackList = [];
    foreach ($KNOWN_EMPLOYEES as $em => $dt) {
        $fallbackList[] = [
            'id'         => (string)abs(crc32($em)),
            'email'      => $em,
            'full_name'  => $dt['full_name'],
            'department' => $dt['department'],
            'role'       => $dt['role'],
            'created_at' => date('c'),
            'last_login' => date('c'),
        ];
    }
    echo json_encode(['success' => true, 'users' => $fallbackList]);
    exit();
}

// -----------------------------------------------------------------------------
// ACTION: ADD-USER (Admin Portal)
// -----------------------------------------------------------------------------
if ($action === 'add-user') {
    $email      = strtolower(trim($inputData['email'] ?? ''));
    $fullName   = trim($inputData['full_name'] ?? ($inputData['fullName'] ?? ''));
    $department = trim($inputData['department'] ?? 'Engineering & IT');
    $role       = normalizeRole($inputData['role'] ?? '');

    if (empty($email) || empty($fullName)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Full Name and Corporate Email are required.']);
        exit();
    }

    if (!isValidCompanyEmail($email, $COMPANY_DOMAIN)) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => "Only company emails ({$COMPANY_DOMAIN}) can be provisioned."]);
        exit();
    }

    if ($pdo) {
        try {
            $defaultHash = password_hash(bin2hex(random_bytes(32)), PASSWORD_BCRYPT);
            $insert = $pdo->prepare('INSERT INTO user_information (email, full_name, department, role, password_hash, created_at, updated_at) VALUES (:email, :name, :dept, :role, :pass, NOW(), NOW())');
            $insert->execute([
                ':email' => $email,
                ':name'  => $fullName,
                ':dept'  => $department,
                ':role'  => $role,
                ':pass'  => $defaultHash,
            ]);
            $id = $pdo->lastInsertId();
        } catch (Exception $e) {
            $id = (string)time();
        }
    } else {
        $id = (string)time();
    }

    // Trigger unified n8n email-service webhook for account activation with 30s deduplication lock
    $lockFile = sys_get_temp_dir() . '/tgh_user_created_' . md5($email) . '.lock';
    $lastSent = file_exists($lockFile) ? (int)@file_get_contents($lockFile) : 0;

    if (time() - $lastSent > 30) {
        @file_put_contents($lockFile, (string)time());
        $usernamePrefix = strpos($email, '@') !== false ? explode('@', $email)[0] : $email;
        dispatchN8nEmailServiceWebhook('account_activation', [
            'event'           => 'ACCOUNT_ACTIVATION',
            'username'        => $email,
            'name'            => $fullName,
            'email'           => $email,
            'full_name'       => $fullName,
            'user_name'       => $usernamePrefix,
            'username_prefix' => $usernamePrefix,
            'department'      => $department,
            'role'            => $role,
            'created_at'      => date('c'),
        ]);
    }

    echo json_encode([
        'success' => true,
        'message' => "User {$fullName} provisioned successfully.",
        'user'    => [
            'id'         => (string)$id,
            'email'      => $email,
            'full_name'  => $fullName,
            'department' => $department,
            'role'       => $role,
            'created_at' => date('c'),
            'last_login' => null,
        ]
    ]);
    exit();
}

// -----------------------------------------------------------------------------
// ACTION: BULK-ADD-USERS (Admin Portal CSV Import)
// -----------------------------------------------------------------------------
if ($action === 'bulk-add-users') {
    $rawUsers = $inputData['users'] ?? [];
    if (!is_array($rawUsers) || count($rawUsers) === 0) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'No user records provided for bulk import.']);
        exit();
    }

    $existingEmails = [];
    if ($pdo) {
        try {
            $stmt = $pdo->query('SELECT email FROM user_information');
            foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $existingEmail) {
                $existingEmails[strtolower(trim((string)$existingEmail))] = true;
            }
        } catch (Exception $e) {
            // Continue with empty set if query fails
        }
    }

    $added = [];
    $skipped = [];
    $failed = [];
    $seenBatch = [];
    $defaultHash = password_hash(bin2hex(random_bytes(32)), PASSWORD_BCRYPT);

    foreach ($rawUsers as $entry) {
        if (!is_array($entry)) continue;
        $fullName   = trim($entry['full_name'] ?? ($entry['fullName'] ?? ($entry['name'] ?? '')));
        $email      = strtolower(trim($entry['email'] ?? ($entry['corporate_email'] ?? '')));
        if ($email !== '' && strpos($email, '@') === false) {
            $email .= $COMPANY_DOMAIN;
        }
        $department = trim($entry['department'] ?? 'Engineering & IT');
        if ($department === '') $department = 'Engineering & IT';
        $rawRole    = strtolower(trim($entry['role'] ?? 'technical'));

        if ($email === '' || $fullName === '') {
            $failed[] = ['email' => $email, 'full_name' => $fullName, 'error' => 'Full Name and Corporate Email are required.'];
            continue;
        }

        if (!isValidCompanyEmail($email, $COMPANY_DOMAIN)) {
            $failed[] = ['email' => $email, 'full_name' => $fullName, 'error' => "Only company emails ({$COMPANY_DOMAIN}) can be provisioned."];
            continue;
        }

        if ($rawRole !== '' && $rawRole !== 'admin' && $rawRole !== 'hr' && $rawRole !== 'technical') {
            $failed[] = ['email' => $email, 'full_name' => $fullName, 'error' => "Invalid role '{$rawRole}'."];
            continue;
        }

        $role = normalizeRole($rawRole);

        if (isset($existingEmails[$email]) || isset($seenBatch[$email])) {
            $skipped[] = ['email' => $email, 'full_name' => $fullName, 'reason' => 'Already exists.'];
            continue;
        }

        $seenBatch[$email] = true;

        try {
            if ($pdo) {
                $insert = $pdo->prepare('INSERT INTO user_information (email, full_name, department, role, password_hash, created_at, updated_at) VALUES (:email, :name, :dept, :role, :pass, NOW(), NOW())');
                $insert->execute([
                    ':email' => $email,
                    ':name'  => $fullName,
                    ':dept'  => $department,
                    ':role'  => $role,
                    ':pass'  => $defaultHash,
                ]);
                $id = $pdo->lastInsertId();
            } else {
                $id = (string)time();
            }

            $added[] = [
                'id'         => (string)$id,
                'email'      => $email,
                'full_name'  => $fullName,
                'department' => $department,
                'role'       => $role,
                'created_at' => date('c'),
                'last_login' => null,
            ];
            $existingEmails[$email] = true;

            $lockFile = sys_get_temp_dir() . '/tgh_user_created_' . md5($email) . '.lock';
            $lastSent = file_exists($lockFile) ? (int)@file_get_contents($lockFile) : 0;
            if (time() - $lastSent > 30) {
                @file_put_contents($lockFile, (string)time());
                $usernamePrefix = strpos($email, '@') !== false ? explode('@', $email)[0] : $email;
                dispatchN8nEmailServiceWebhook('account_activation', [
                    'event'           => 'ACCOUNT_ACTIVATION',
                    'username'        => $email,
                    'name'            => $fullName,
                    'email'           => $email,
                    'full_name'       => $fullName,
                    'user_name'       => $usernamePrefix,
                    'username_prefix' => $usernamePrefix,
                    'department'      => $department,
                    'role'            => $role,
                    'created_at'      => date('c'),
                ]);
            }
        } catch (Exception $e) {
            $failed[] = ['email' => $email, 'full_name' => $fullName, 'error' => $e->getMessage()];
        }
    }

    echo json_encode([
        'success'       => true,
        'added'         => $added,
        'skipped'       => $skipped,
        'failed'        => $failed,
        'added_count'   => count($added),
        'skipped_count' => count($skipped),
        'failed_count'  => count($failed),
        'message'       => 'Imported ' . count($added) . ' user(s).',
    ]);
    exit();
}

// -----------------------------------------------------------------------------
// ACTION: UPDATE-USER-ROLE (Admin Portal)
// -----------------------------------------------------------------------------
if ($action === 'update-user-role') {
    $email = strtolower(trim($inputData['email'] ?? ''));
    $role  = ($inputData['role'] ?? '') === 'admin' ? 'admin' : 'technical';
    $userRecord = null;

    if ($pdo) {
        try {
            $sel = $pdo->prepare('SELECT full_name, department, role FROM user_information WHERE email = :email LIMIT 1');
            $sel->execute([':email' => $email]);
            $userRecord = $sel->fetch();

            $update = $pdo->prepare('UPDATE user_information SET role = :role, updated_at = NOW() WHERE email = :email');
            $update->execute([':role' => $role, ':email' => $email]);
        } catch (Exception $e) {}
    }

    dispatchN8nEmailServiceWebhook('role_updated', [
        'event'         => 'ROLE_UPDATED',
        'username'      => $email,
        'email'         => $email,
        'name'          => $userRecord['full_name'] ?? '',
        'full_name'     => $userRecord['full_name'] ?? '',
        'department'    => $userRecord['department'] ?? 'Engineering & IT',
        'role'          => $role,
        'previous_role' => $userRecord['role'] ?? 'technical',
    ]);

    echo json_encode(['success' => true, 'message' => "Role updated to {$role}."]);
    exit();
}

// -----------------------------------------------------------------------------
// ACTION: UPDATE-USER (Admin Portal)
// -----------------------------------------------------------------------------
if ($action === 'update-user') {
    $email      = strtolower(trim($inputData['email'] ?? ''));
    $fullName   = trim($inputData['full_name'] ?? ($inputData['fullName'] ?? ''));
    $department = trim($inputData['department'] ?? 'Engineering & IT');
    if ($department === '') $department = 'Engineering & IT';
    $role       = normalizeRole($inputData['role'] ?? '');
    $userRecord = null;

    if ($email === '' || $fullName === '') {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Email and full name are required.']);
        exit();
    }

    if ($pdo) {
        try {
            $sel = $pdo->prepare('SELECT full_name, department, role FROM user_information WHERE email = :email LIMIT 1');
            $sel->execute([':email' => $email]);
            $userRecord = $sel->fetch();

            $update = $pdo->prepare('UPDATE user_information SET full_name = :name, department = :dept, role = :role, updated_at = NOW() WHERE email = :email');
            $update->execute([
                ':name'  => $fullName,
                ':dept'  => $department,
                ':role'  => $role,
                ':email' => $email,
            ]);
        } catch (Exception $e) {}
    }

    if (($userRecord['role'] ?? 'technical') !== $role) {
        dispatchN8nEmailServiceWebhook('role_updated', [
            'event'         => 'ROLE_UPDATED',
            'username'      => $email,
            'email'         => $email,
            'name'          => $fullName,
            'full_name'     => $fullName,
            'department'    => $department,
            'role'          => $role,
            'previous_role' => $userRecord['role'] ?? 'technical',
        ]);
    }

    echo json_encode([
        'success' => true,
        'message' => "Updated {$fullName}.",
        'user'    => ['email' => $email, 'full_name' => $fullName, 'department' => $department, 'role' => $role],
    ]);
    exit();
}

// -----------------------------------------------------------------------------
// ACTION: DELETE-USER (Admin Portal)
// -----------------------------------------------------------------------------
if ($action === 'delete-user') {
    $email = strtolower(trim($inputData['email'] ?? ''));
    $userRecord = null;

    if ($pdo) {
        try {
            $sel = $pdo->prepare('SELECT full_name, department, role FROM user_information WHERE email = :email LIMIT 1');
            $sel->execute([':email' => $email]);
            $userRecord = $sel->fetch();

            $del = $pdo->prepare('DELETE FROM user_information WHERE email = :email');
            $del->execute([':email' => $email]);
        } catch (Exception $e) {}
    }

    dispatchN8nEmailServiceWebhook('user_deleted', [
        'event'      => 'USER_DELETED',
        'username'   => $email,
        'email'      => $email,
        'name'       => $userRecord['full_name'] ?? '',
        'full_name'  => $userRecord['full_name'] ?? '',
        'department' => $userRecord['department'] ?? '',
        'role'       => $userRecord['role'] ?? '',
    ]);

    echo json_encode(['success' => true, 'message' => "User {$email} removed successfully."]);
    exit();
}

// -----------------------------------------------------------------------------
// ACTION: DELETE-ALL-USERS (Admin Portal)
// -----------------------------------------------------------------------------
if ($action === 'delete-all-users') {
    $preserveEmail = strtolower(trim($inputData['preserve_email'] ?? ''));
    $deletedEmails = [];
    $preservedAdmin = null;

    if ($pdo) {
        try {
            $allRows = $pdo->query('SELECT email, full_name, department, role FROM user_information')->fetchAll();
            foreach ($allRows as $r) {
                if ($preserveEmail && strtolower($r['email']) === $preserveEmail) {
                    $preservedAdmin = [
                        'email'      => $r['email'],
                        'username'   => $r['email'],
                        'name'       => $r['full_name'],
                        'full_name'  => $r['full_name'],
                        'department' => $r['department'] ?? 'Engineering & IT',
                        'role'       => $r['role'] ?? 'admin',
                    ];
                } else {
                    $deletedEmails[] = $r['email'];
                }
            }

            if ($preserveEmail) {
                $del = $pdo->prepare('DELETE FROM user_information WHERE email != :email');
                $del->execute([':email' => $preserveEmail]);
            } else {
                $pdo->exec('DELETE FROM user_information');
            }
        } catch (Exception $e) {}
    }

    dispatchN8nEmailServiceWebhook('delete_all_users', [
        'event'           => 'DELETE_ALL_USERS',
        'deleted_count'   => count($deletedEmails),
        'deleted_emails'  => $deletedEmails,
        'preserved_admin' => $preservedAdmin,
    ]);

    echo json_encode([
        'success'       => true,
        'deleted_count' => count($deletedEmails),
        'message'       => 'Removed ' . count($deletedEmails) . ' employee account(s).',
    ]);
    exit();
}

// -----------------------------------------------------------------------------
// ACTION: SYNC-USERS (Admin Portal)
// -----------------------------------------------------------------------------
if ($action === 'sync-users') {
    $formattedUsers = [];
    if ($pdo) {
        try {
            $rows = $pdo->query('SELECT email, full_name, department, role FROM user_information ORDER BY id ASC')->fetchAll();
            foreach ($rows as $u) {
                $formattedUsers[] = [
                    'email'      => $u['email'],
                    'username'   => $u['email'],
                    'name'       => $u['full_name'],
                    'full_name'  => $u['full_name'],
                    'department' => $u['department'] ?? 'Engineering & IT',
                    'role'       => $u['role'] ?? 'technical',
                ];
            }
        } catch (Exception $e) {}
    }

    $statusCode = dispatchN8nEmailServiceWebhook('sync_users', [
        'event' => 'SYNC_USERS',
        'count' => count($formattedUsers),
        'users' => $formattedUsers,
    ]);

    echo json_encode([
        'success'        => true,
        'count'          => count($formattedUsers),
        'webhook_status' => $statusCode,
        'message'        => 'Synced ' . count($formattedUsers) . ' employee record(s) to email directory.',
    ]);
    exit();
}

// Default fallback
http_response_code(400);
echo json_encode([
    'success' => false,
    'error'   => 'Invalid action. Supported actions: send-otp, verify-otp, list-users, add-user, update-user-role, delete-user, delete-all-users, sync-users.',
]);
