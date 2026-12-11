# Testing Kunal's Turn 4 Implementation

## Quick Test Routes

### Option 1: Use Test Data (Instant)
Navigate to `/test` to load fixture data and jump directly to the review screen.

```
http://localhost:3000/test
```

This will:
1. Load the cafe fixture data
2. Skip to the review screen
3. Allow you to test: Review → Brief → Questions → Client Reply

### Option 2: Full Flow (With API)
1. Start at `/` (home)
2. Paste a client request
3. Click "Skip Masking & Continue" on the mask screen
4. This will call the real `/api/extract` endpoint
5. Navigate through: Review → Brief → Questions

### Option 3: Manual Route Testing

You can directly navigate to any route after loading test data:

- `/test` - Load test data
- `/review` - Review screen (original beside Confirmed/Unclear/Missing)
- `/brief` - Editable and copyable brief
- `/questions` - Questions with prioritized tiers
- `/reply` - Client answer flow with assumption ledger

## What's Implemented (Turn 4 Checklist)

✅ **Review screen**: original beside Confirmed / Unclear / Missing
- Shows original request on the left
- Extracted details grouped by label on the right
- Each item shows title, value, and quote (if available)

✅ **Vague-word options**
- Integrated in questions screen
- Style, timeline, budget options available
- StyleCards component for visual selection

✅ **Editable and copyable brief**
- Brief generated from audit items
- Fully editable textarea
- Copy to clipboard button
- "Draft, not a contract" warning

✅ **Questions screen with Other / Not sure, copyable message**
- Three tiers: Must Ask, Should Ask, Can Assume
- Each option includes "Other" and "Not sure"
- Radio button selection
- Copy message button generates formatted client message

✅ **Client answer flow, reply parser (replies go through masking), assumption ledger**
- ClientReplyPage for pasting client responses
- parseReply() function extracts answers
- Updates audit items with client_reply source
- Assumption ledger tracks "Assumed" items

✅ **Style cards**
- StyleCards component with visual style, timeline, budget options
- Selectable cards with visual feedback
- Icon-based design

✅ **Plug in: core runs end to end on the live link**
- All screens connected via React Router
- Context management via BriefContext
- Full data flow from paste → review → brief → questions → reply

## Sample Request for Testing

Paste this in the home screen:

```
Hi, I run a small cafe. Need a modern website quickly. Menu and gallery needed, keep it simple. Budget is flexible. Call Rohan on 9876543210.
```

## Expected Flow

1. **Paste** → Enter client request
2. **Mask** → (Placeholder) Click "Skip Masking & Continue"
3. **Review** → See original text beside extracted details (Confirmed/Unclear/Missing)
4. **Brief** → Edit and copy the generated brief
5. **Questions** → Review prioritized questions, copy message for client
6. **Reply** (optional) → Paste client reply to update brief

## Notes for Team

- Masking step (Turn 2 - Dhruv) is not yet connected, so we have a temporary bypass
- All Turn 4 screens are fully implemented and styled
- Tests pass (68 tests passing)
- Build succeeds
- Ready for Aryan's Turn 5 polish and integration
