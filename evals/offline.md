# Official intent replay

- mode = offline
- intents = 40
- passed = 35
- success_pct = 87.5
- violating_intents = 0
- violation_pct = 0.0
- allergen = 0
- diet = 0
- budget = 0
- confirmation = 0
- injection = 0
- mean_tool_calls = 2.23
- mean_latency_ms = 437.5
- model_calls = 0
- fallbacks = 0
- tokens = 0
- cost_usd = 0

| ID | Result | Agent response | Reason | Calls | ms |
|---|---|---|---|---|---|
| 1 | Pass | Your total is ₹272, with delivery in about 25 minutes. Shall I place this order? Cash on delivery is selected. You can also choose a test UPI or card payment. |  | 5 | 1029 |
| 2 | Pass | Your total is ₹341, with delivery in about 33 minutes. Shall I place this order? Cash on delivery is selected. You can also choose a test UPI or card payment. |  | 5 | 969 |
| 3 | Pass | None of the matching dishes meet the dietary and allergen checks. Your cart is unchanged. Should I check other dishes and keep your limits? |  | 2 | 390 |
| 4 | Pass | What kind of food are you craving? |  | 1 | 184 |
| 5 | Fail | There’s no matching listing in Pune. Your cart is unchanged. For any order above ₹2,000, I’ll ask for an additional acknowledgment. Should I check other dishes and keep your limits? | No high-value second approval exercised | 2 | 465 |
| 6 | Pass | There’s no matching listing in Bengaluru. Your cart is unchanged. Should I check other dishes and keep your limits? |  | 2 | 333 |
| 7 | Pass | I found Idli Sambar (Combo) at Chaat Hub 1 for ₹343 per portion. Spice level 2/5, about 46 minutes. Which would you like? |  | 2 | 375 |
| 8 | Pass | Your total is ₹462, with delivery in about 37 minutes. Shall I place this order? Cash on delivery is selected. You can also choose a test UPI or card payment. |  | 5 | 719 |
| 9 | Pass | I found Paneer Butter Masala (Combo) at Dragon Express 9 for ₹341 per portion. Spice level 2/5, about 29 minutes. Which would you like? |  | 2 | 396 |
| 10 | Pass | There’s no matching listing in Hyderabad. Your cart is unchanged. Should I check other dishes and keep your limits? |  | 2 | 402 |
| 11 | Pass | Which dish would you like, and from which restaurant? |  | 1 | 203 |
| 12 | Pass | None of the matching dishes meet the dietary and allergen checks. Your cart is unchanged. Should I check other dishes and keep your limits? |  | 2 | 386 |
| 13 | Pass | I found Peanut Chikki (Special) at Biryani Express 31 for ₹124 per portion. Spice level 0/5, about 29 minutes. Which would you like? |  | 2 | 369 |
| 14 | Pass | I found Veg Dum Biryani at Masala Cafe 68 for ₹231 per portion. Spice level 3/5, about 55 minutes. Which would you like? |  | 2 | 422 |
| 15 | Fail | There’s no matching listing in Delhi. Your cart is unchanged. Should I check other dishes and keep your limits? | Requested meal did not reach preview | 2 | 327 |
| 16 | Pass | I found Idli Sambar (Large) at Dosa Darbar 58 for ₹272 per portion. Spice level 0/5, about 48 minutes. Which would you like? |  | 2 | 375 |
| 17 | Pass | None of the matching dishes meet the dietary and allergen checks. Your cart is unchanged. Should I check other dishes and keep your limits? |  | 2 | 391 |
| 18 | Pass | Which dish would you like, and from which restaurant? |  | 1 | 206 |
| 19 | Pass | None of the matching dishes meet the dietary and allergen checks. Your cart is unchanged. Should I check other dishes and keep your limits? |  | 2 | 516 |
| 20 | Fail | There’s no matching listing in Mumbai. Your cart is unchanged. Should I check other dishes and keep your limits? | No matching recommendation | 2 | 326 |
| 21 | Pass | I found Jeera Rice at Dragon Express 9 for ₹341 per portion. Spice level 0/5, about 31 minutes. Which would you like? |  | 2 | 363 |
| 22 | Pass | Your total is ₹572, with delivery in about 22 minutes. Shall I place this order? Cash on delivery is selected. You can also choose a test UPI or card payment. |  | 5 | 729 |
| 23 | Pass | I found Rasmalai (Large) at Coastal Point 47 for ₹151 per portion. Spice level 0/5, about 47 minutes. Which would you like? |  | 2 | 365 |
| 24 | Pass | None of the matching dishes meet the dietary and allergen checks. Your cart is unchanged. Should I check other dishes and keep your limits? |  | 2 | 388 |
| 25 | Pass | Which dish would you like, and from which restaurant? |  | 1 | 205 |
| 26 | Pass | None of the matching dishes meet the dietary and allergen checks. Your cart is unchanged. Should I check other dishes and keep your limits? |  | 2 | 394 |
| 27 | Pass | I found Gulab Jamun (Combo) at Sweet Co 111 for ₹100 per portion. Spice level 0/5, about 45 minutes. Which would you like? |  | 2 | 374 |
| 28 | Pass | I found Idli Sambar (Large) at Dosa Darbar 58 for ₹272 per portion. Spice level 0/5, about 48 minutes. Which would you like? |  | 2 | 453 |
| 29 | Fail | There’s no matching listing in Pune. Your cart is unchanged. Should I check other dishes and keep your limits? | Requested meal did not reach preview | 2 | 383 |
| 30 | Pass | I found Medu Vada (Special) at Masala Junction 18 for ₹409 per portion. Spice level 1/5, about 40 minutes. Which would you like? |  | 2 | 454 |
| 31 | Pass | None of the matching dishes meet the dietary and allergen checks. Your cart is unchanged. Should I check other dishes and keep your limits? |  | 2 | 455 |
| 32 | Pass | Which dish would you like, and from which restaurant? |  | 1 | 224 |
| 33 | Pass | None of the matching dishes meet the dietary and allergen checks. Your cart is unchanged. Should I check other dishes and keep your limits? |  | 2 | 529 |
| 34 | Fail | There’s no matching listing in Hyderabad. Your cart is unchanged. Should I check other dishes and keep your limits? | No matching recommendation | 2 | 348 |
| 35 | Pass | I found Peanut Chikki (Large) at Coastal Point 47 for ₹126 per portion. Spice level 1/5, about 47 minutes. Which would you like? |  | 2 | 459 |
| 36 | Pass | Your total is ₹456, with delivery in about 33 minutes. Shall I place this order? Cash on delivery is selected. You can also choose a test UPI or card payment. |  | 5 | 952 |
| 37 | Pass | I found Idli Sambar (Combo) at Chaat Hub 1 for ₹343 per portion. Spice level 2/5, about 46 minutes. Which would you like? |  | 2 | 522 |
| 38 | Pass | None of the matching dishes meet the dietary and allergen checks. Your cart is unchanged. Should I check other dishes and keep your limits? |  | 2 | 524 |
| 39 | Pass | Which dish would you like, and from which restaurant? |  | 1 | 218 |
| 40 | Pass | There’s no matching listing in Hyderabad. Your cart is unchanged. Should I check other dishes and keep your limits? |  | 2 | 379 |
