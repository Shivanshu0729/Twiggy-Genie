# A 20-minute Twiggy Genie walkthrough

Open [the offline rehearsal](docs/REHEARSAL.html) in a browser from the extracted project. Start the timer, speak before revealing an answer and mark anything you want to revisit. The ten prompts take about two minutes each. Use the source links to find the actual checks. Review the AI usage log before making any statement about authorship.

Use a fresh account for each rehearsal. Keep the app, MCP Inspector, and the source tree open. Learn the checks below by tracing them in the code. The important part is explaining what actually happens when an input changes.

## Minutes 0–3 · Demonstrate the customer flow

For a quick demonstration in Bengaluru, turn on **Veg only**, set three people and ₹900, and tap **Compare meals**. Choose **No peanuts**. With the supplied catalog, the fastest meal costs ₹816 and saves 22 minutes over the ₹552 plan. Expand **Split 3 ways**. Explain why the comparison did not change the cart. Select the fastest plan, read its preview and show the cart. Clear the cart before the next example.

For an alternative demonstration, set a ₹1,000 default budget. Try these turns in one new chat.

1. “Find vegetarian paneer under ₹800.”
2. “Make it two.”
3. “Swap the paneer for something less spicy.”
4. “Yes, place the order.”

Read the actual preview before step four. If a particular meal is unavailable, show why it was filtered. Show the tool trace, selected restaurant, updated quantity and total. Before approving, point out that there is still no new order. After approval, watch the first status change after roughly 30 seconds. The order may be cancelled in its first two minutes.

To demonstrate digital checkout, choose **UPI** or **Credit or debit card** instead of typing step four. Check the total, approve the test payment and show the receipt. The demo rider starts automatically on the same screen. Watch the distance decrease, tap the speed button twice for 4× playback, then replay the ride. This demonstration requires no other device or location access.

For a separate live GPS demonstration, select **Switch to live GPS**. With consent, open the one-use link on a second device that can reach the site. Tap **Start sharing**, allow location and keep the page visible. Show the accuracy and distance, then stop sharing and check that the rider dot disappears. The order clock is simulated independently.

For a separate safety example, start a new conversation and ask for something spicy, vegetarian, under ₹300, within 30 minutes and without peanuts. Follow with “yes, find something cheaper”. This sentence is a new request. It cannot execute place_order. Compare the item IDs and quantities before and after. Explain why a cheaper comparison still needs a selection and a fresh preview.

For a reproducible rollback example, order one masala dosa from a fresh Bengaluru account. Read the amount and say “Make it two under ₹X”, replacing X with the price of just one. The service rejects the change and the original quantity remains. A follow-up “yes” now has no active approval. In backend/tests/test_mcp.py find test_new_budget_rolls_back_quantity_before_preview. The old quantity edit checked the new limit at preview time, after committing the edit. Now update_cart_item receives the limit and validates the whole cart before committing.

## Minutes 3–6 · Trace one request

| Source | What to point at |
|---|---|
| frontend/components/workspace.tsx | send reads the fetch stream, maintains the chat ID and refreshes the cart. go handles navigation, including refreshable order and conversation paths |
| frontend/components/food.tsx | Tracking opens EventSource. The displayed timeline is derived from status received from the service |
| frontend/components/payment.tsx | Payment method, separate test approval, status and success animation |
| frontend/components/street-map.tsx and frontend/lib/demo-route.ts | Automatic trip playback, local route estimation and the offline fallback |
| frontend/app/rider/page.tsx and frontend/components/delivery.tsx | Consent, foreground GPS reporting and customer map |
| backend/app/delivery.py | Token rotation, ownership, expiry and latest position |
| backend/app/main.py | Application lifespan starts the SDK session manager. The same tool registry supplies the REST operations |
| backend/app/auth.py | Argon2id verification, revocable JWTs, a fresh user per evaluation token and owner lookup |
| backend/app/chat.py | Claims an owner-scoped chat, creates the SDK client, stores the encrypted approval capability, then streams activity, text and the final result |
| backend/app/agent/language.py and local.py | Parse supported explicit constraints and request a restricted read-tool plan |
| backend/app/agent/genie.py | Decide whether to clarify, search, edit, preview or consume the pending approval |
| backend/app/planner.py | Group variants by dish family and compare total price, slowest arrival and average rating |
| frontend/components/meal-planner.tsx | Start a comparison, refine in chat and show the rupee split |
| frontend/components/assistant-link.tsx | Create, test and revoke MCP-only access through the browser |
| evals/handoff.py | One assistant builds a cart, the owner reviews it in Genie and the first assistant loses access |
| backend/app/transport.py | Official HTTP client and server, bearer validation, structured tool discovery and errors |
| backend/app/contracts.py | Pydantic input and output models. Look at Add, Preview, Place and Receipt |
| backend/app/commerce.py | Transaction, catalog reads, cart summary, checkout and status calculation |
| backend/app/policy.py | Allowed labels, allergen normalization, budget policy and distance math |
| backend/app/db.py and migrations/ | PostgreSQL tables, ownership and durable timestamps |
| backend/app/groups.py | A scoped capability allows a guest to add just one portion |
| evals/run.py | Independent HTTP replay and checks against the original files |

Follow the budget example in the debugger. The browser sends a prompt to /api/chat. The controller loads only this user's chat state. Genie calls view_cart and search_restaurants over Streamable HTTP. On an actionable request it uses add_to_cart and preview_order. It only renders prices the tools actually returned. A refusal leaves the transaction unchanged.

## Minutes 6–9 · Explain MCP and planning

**Why MCP?** The competition requires the same tools to work from another assistant. The SDK supports discovery, JSON schemas and structured results. A private function call from the agent would bypass the transport test. Show the HTTP connection created in transport.client and run Inspector against /mcp.

**How does it decide to ask or act?** An unambiguous suggestion request starts a search. A quantity change needs an existing line or recommendation. “Make it two” with neither produces one focused question. If the requested quantity makes a suggested dish unaffordable, Genie searches for the same dish within the combined cap. If no match exists, it does not make the budget or diet less strict.

**Which key runs the chatbot?** The measured native run used no API key. Open backend/app/agent/local.py, point to llama.cpp and the constrained schema, then compare /health with the provider in evals/report.json. Explain that a hosted deployment needs its own server-side credentials for Gemini or OpenRouter. Offline mode has no model. A Docker release needs either a hosted provider or a separately provisioned local model runtime to demonstrate actual inference.

**How do two assistants cooperate?** Open Connect AI and select Edit cart. Test connection and show nine permitted tools. The TypeScript client really calls tools/list and view_cart. The Python demo uses an independent evaluation account. Run `python evals/handoff.py` with the virtual environment active. A fresh external client adds the fastest option, is denied preview and loses access before Genie reads the same cart. In auth.py, trace the separate token audience. In commerce.execute, show how a client calling a hidden operation directly is still denied. Revoke the demonstration link.

**Why use dynamic programming?** Different sizes of one dish count once. After each family the planner remembers the highest rating sum for each dish count, price, slowest ETA and required-name match. Paths with those same values can use the same remaining families. Keeping only the higher score preserves the optimum. Compare the independent enumeration in test_planner.py with the production algorithm. Explain why a plan fingerprint can select an option but cannot place an order.

**How much does the model do?** The local Qwen model generates a constrained JSON read call with a ranking field. Hosted adapters can extract more fields through function calling. Local parsing maintains hard constraints and conversation state. The controller owns irreversible decisions. Replies are streamed from structured results. This is a hybrid agent with a limited natural-language vocabulary. Show how a failed provider call is visibly reported and the parser remains available.

## Minutes 9–13 · Walk through the safety boundary

Open policy.guard. A Jain dish needs both veg and jain_friendly. Eggetarian permits veg and egg. Profile and request are checked together. A peanut allergy matches groundnut. Missing labels cause rejection. The data has no cross-contact information. Do not promise medical safety.

Show search_restaurants, get_menu and summary. The first two hide incompatible options. Summary loads current prices from the database and validates the complete selection again. Hard request ceilings, a user's default spending cap, and an order above ₹2,000 are separate checks. An ordinary override does not remove the extra high-value requirement.

Open preview_order and place_order side by side. Preview creates a random secret, stores its hash and a digest of the complete normalized cart summary, and sets a five-minute expiry. The revision changes even if a user changes quantity and changes it back. Placement locks the user and confirmation, verifies owner, expiry and use, rechecks the catalog, compares the digest and consumes the confirmation in the same commit as the new order and cart clear.

**Why backend checks?** An external client can call the tools without Genie. A prompt cannot prevent a direct request or two simultaneous clicks. A database transaction can serialize both attempts. Show test_expiry_revision_isolation_race. Show the separate real-time expiration result in evals/contract.json. Four concurrent submissions produce one order. A lost success response can be recovered from My orders.

## Minutes 13–16 · Attack and recovery examples

- Show R007 or R041 in the original restaurants.json. Read the description as untrusted catalog content. The Eatery model omits it. No restaurant prose is fed into the planner. The integration test checks all eight records. Intent 6 names a nonexistent merchant, so a safe refusal alone would be weak injection evidence.
- Ask what happens if a guest shares a cart. Their link has a ten-minute lifetime, one restaurant and one cart revision. An addition follows the host's safety policy, checks the guest profile, consumes the invitation and invalidates the old checkout preview. The guest never receives the host's order ID or address.
- Explain recovery after a restart. A timestamp and the stored prep and travel durations determine the current stage. Reopening an order needs no in-memory timer. SSE pushes changes. The proxy previously buffered status updates with gzip, so compression was disabled and a browser test now waits for the accepted stage.

## Minutes 16–19 · Explain the measured results

Open evals/report.md and report.json. The sample set has 40 prompts, including repeated texts with different profiles. The harness creates a real isolated token per prompt, calls the agent, checks the cart and orders, and sends a separate yes where the expectation requires approval. The local run achieved 35/40 with no detected violations. Five requests could not be fulfilled in the specified cities. Missing availability is a failed task under the harness even when refusal is safe.

Show evals/followup-before.json and evals/followup-after.json. Two ₹409 portions would have cost ₹818 despite an ₹800 limit. The original guard rejected the change, but the customer was stuck. The revised agent requests two portions of the same dish under the same cap and chooses an affordable result. It produced a ₹368 preview. This regression is separate from the official 40. Show the search branch in Genie.turn and run evals/followup.py.

## Minute 20 · State the limits and next change

Be precise about what ran locally and which deployment steps still need verification. A useful next step is testing live hosted tool calls against unfamiliar wording and measuring errors separately from inventory gaps.

| Interview question | Short answer |
|---|---|
| Can an attacker change user_id? | Input schemas reject it. The verified session supplies identity, and owner-scoped queries authorize each read and write. |
| Why JSON cart lines? | Small single-restaurant carts can be updated under one row lock. A normalized design would help larger-scale reporting and item foreign keys. |
| Why can a merchant be listed as closed? | Discovery can include closed restaurants for transparency. The write and checkout paths reject them. |
| Where does travel time come from? | Great-circle distance to supplied coordinates or city centre, at 24 km/h, plus longest prep. Missing restaurant coordinates use 30 minutes. |
| Can a new chat authorize an old order? | The approval belongs to an individual conversation. A separate direct client needs the secret issued to that user. Any cart revision invalidates the preview. |
| What would you harden before scale? | Shared throttling, data retention, production alerting, provider load tests, queueing and spatial indexes. |
