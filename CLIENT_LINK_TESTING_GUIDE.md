# Client Link Testing Guide

## Quick Start

**1. Environment Setup (.env.local):**
```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

**2. Database Setup:**
```bash
# In Supabase SQL Editor, run: supabase/client_links.sql
```

**3. Start Application:**
```bash
npm test   # Verify: 192 tests pass
npm run dev
# Open http://localhost:5173
```

**4. Requirements:**
- ✅ Supabase configured
- ✅ `client_links` table created
- ✅ Signed in with Google (guest mode won't show client link UI)

---

## Test Scenario 1: Create and Share a Client Link

### Sample Brief Request

Paste this in the text box:

```
Need a website for my cafe "Coffee Corner". 
Must have online menu, photo gallery, and customer reviews.
Budget: Around 75,000 rupees
Timeline: Need it by March 30th
Contact: owner@coffeecorner.com
Phone: 9876543210
I'll provide content myself.
```

### Steps

1. Navigate to `http://localhost:5173/`
2. **Sign in with Google** (REQUIRED - guest mode won't work)
3. Paste the sample request above
4. Click **"Analyze request"** and wait for completion
5. Click **"Save brief"** (this generates the briefId needed for links)
6. Navigate to **"Details"** page
7. Scroll to **"Client questions link"** section
8. Click **"Create client link"**
9. **COPY THE LINK IMMEDIATELY** - format: `http://localhost:5173/answer#<43-char-token>`
10. Click "Done"

### Expected Behavior

- ✅ Link format: `http://localhost:5173/answer#<43-character-base64url-token>`
- ✅ Copy button copies to clipboard
- ✅ After "Done", shows "Active" status with expiry time
- ✅ "Extend 24h" and "Revoke" buttons appear

---

## Test Scenario 2: Client Answers Questions

### Steps

1. **Open in incognito/private window** (to simulate client without login)
2. Paste the copied link
3. **Verify token disappears from URL bar** after page loads
4. Answer at least one question:
   - Select a lettered option (a, b, c, etc.)
   - OR type text in "Other" field (e.g., "55000", "By March 15")
   - OR select "Not sure"
5. Click **"Submit answers"**

### Expected Behavior

- ✅ Questions show masked text (no personal details like names/emails)
- ✅ Each question has lettered options + "Other" + "Not sure"
- ✅ After submit: "Thank you" message
- ✅ Trying again: "Already answered" message (409 error)

---

## Test Scenario 3: Merge Client Answers

### Steps

1. Return to the signed-in window
2. Navigate to the Details page of the same brief
3. See **"Client answered"** badge and "Ready to merge" status
4. Click **"Merge answers"**
5. Wait for completion

### Expected Behavior

- ✅ Badge changes to **"Merged"**
- ✅ New version created in "Scope history" with trigger `'client_link'`
- ✅ Answered questions removed from pending
- ✅ Audit items show confirmed values from answers
- ✅ Brief automatically saved

---

## Test Scenario 4: Link Management

### Extend Link (before client submits)
1. Click **"Extend 24h"** on active link
2. ✅ Expiry time updates to 24 hours from now

### Revoke Link (before client submits)
1. Click **"Revoke"** on active link
2. ✅ Status changes to "Revoked"
3. ✅ Opening link shows "Link expired or revoked"

### Expired Link
1. Wait 24 hours OR update `expires_at` in database to past time
2. ✅ Opening link shows "Link expired"
3. ✅ Owner view shows "Expired" status

---

## Test Scenario 5: Error Cases

### Invalid Token
- Open: `http://localhost:5173/answer#invalid_token`
- ✅ Shows "Link not found"

### No Token
- Open: `http://localhost:5173/answer`
- ✅ Shows "Link not found"

### Double Submit
- Submit successfully → Back button → Submit again
- ✅ Shows "Already answered or no longer valid" (409)

### Guest Mode
- Sign out → Create brief as guest → Go to Details
- ✅ **No "Client questions link" section appears**

---

## Database Verification

Check the `client_links` table in Supabase:

```sql
-- View all links with status
SELECT 
  id,
  brief_id,
  created_at,
  expires_at,
  CASE
    WHEN merged_at IS NOT NULL THEN 'merged'
    WHEN submitted_at IS NOT NULL THEN 'submitted'
    WHEN revoked_at IS NOT NULL THEN 'revoked'
    WHEN expires_at < NOW() THEN 'expired'
    ELSE 'active'
  END as status
FROM client_links
ORDER BY created_at DESC;

-- Verify token hash format (should be 64 hex chars)
SELECT 
  id,
  LENGTH(token_hash) as hash_length,
  token_hash ~ '^[a-f0-9]{64}$' as is_valid_sha256
FROM client_links
ORDER BY created_at DESC
LIMIT 1;

-- View answers after submission
SELECT 
  id,
  jsonb_pretty(answers) as answers_json
FROM client_links
WHERE submitted_at IS NOT NULL
ORDER BY created_at DESC
LIMIT 1;
```

---

## Troubleshooting

### "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured"
**Fix:** Set environment variables in `.env.local`:
```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

### Client Link section doesn't appear
**Check:**
- ✅ Signed in (not guest mode)
- ✅ Brief is saved (has an ID)
- ✅ Browser console for errors

### "Could not read answers" when merging
**Check:**
- ✅ Supabase client configured for browser
- ✅ RLS policies: owner can SELECT their own links
- ✅ Browser console for Supabase errors

### Token disappears but questions don't load
**Check:**
- ✅ Browser console for fetch errors
- ✅ `/api/client-answer` endpoint accessible
- ✅ Token is valid (not expired/revoked)

---

## Security Checklist

**Token Security:**
- ✅ Raw token shown once to owner only
- ✅ Token in URL fragment (never sent to server in referrer)
- ✅ Token removed from address bar after reading
- ✅ Only SHA-256 hash stored in database
- ✅ No raw tokens in logs

**Authorization:**
- ✅ Owner endpoints require Bearer JWT
- ✅ User ID taken from verified JWT, never from request body
- ✅ Ownership checked before every operation
- ✅ Public endpoints don't expose IDs or hashes

**Data Privacy:**
- ✅ Only masked ShareQuestion[] sent to client
- ✅ No personal details in questions
- ✅ No token map restoration possible
- ✅ Answers treated as untrusted data

---

## Success Criteria

✅ Owner can create link with pending questions  
✅ Link shows once with copy button  
✅ Token removed from URL after page load  
✅ Client can view and answer questions without login  
✅ Submit prevents double-submission  
✅ Owner sees "Client answered" badge  
✅ Owner can merge answers  
✅ New version created with trigger 'client_link'  
✅ Merged link shows "Merged" badge  
✅ Extend and Revoke buttons work  
✅ Expired/revoked links show appropriate messages  
✅ No raw tokens in logs or database  

**Tests:** 192 passed ✓  
**Build:** Success ✓  
**TypeScript:** No errors ✓
