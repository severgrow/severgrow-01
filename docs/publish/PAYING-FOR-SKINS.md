# Paying for skins: the ways to take money

One page for the owner to choose from (2027-01-01, `docs/look/PLAN-2027-01.md` part I). Nothing here is built.
For sale: Sakura, Toxic and Cap at £5.99 each, as decided. Fees were read on the companies' own pages on
2027-01-01; they change, so read them again before signing.

## On the website

"The seller of record" means that company is the shop: it works out and pays VAT in every country, sends the
receipt and handles refunds and disputes.

| Way | Who is the shop | Fee on a £5.99 sale | You do | Good | Not so good |
| --- | --- | --- | --- | --- | --- |
| **Paddle** | Paddle | 5% + 50 US cents: about 67p | Open an account, pass its review | Made for software and games; the draft sales terms are already written for it | The fixed 50 cents bites on small prices |
| **Stripe Managed Payments** | Stripe | 3.5% + 1.5% + 20p (ordinary UK card): about 50p | Open an account, check that games like ours are accepted | Cheapest with the tax work included | Foreign cards cost more; the sales terms need rewording |
| **Stripe, plain** | You | 1.5% + 20p (ordinary UK card): about 29p | Your own VAT in every country, receipts, disputes | Lowest fee | The tax work is yours; not worth 20p to 40p a sale |

## Inside the phone apps

| Shop | Fee for a small developer | Rule |
| --- | --- | --- |
| **Apple** | 15%, after joining the Small Business Program | A skin bought inside the app uses Apple's own payment. Linking out to our website: the UK regulator (CMA) proposed allowing it in June 2026; no final decision was found. |
| **Google** | 10% for the first $1m a year, plus 5% when Google's own payment is used | Since 30 June 2026 other payment ways are possible in the UK, US and Europe, with Google's conditions. |

Of £5.99, about £1 is UK VAT. After VAT and fees roughly £4.20 to £4.50 is left with Paddle, Stripe
Managed Payments or the phone shops: the choice is about work, not money. (Our sum: £5.99 / 1.2 = £4.99, less the fee.)

## Recommendation

1. **First launch of the apps: sell nothing in them.** It is what the store answers say today, it makes review
   simpler, and the sets that are only sold stay hidden there.
2. **Then the website, with Paddle**, as already decided. Stripe Managed Payments is the one worth a second look:
   about 17p cheaper a sale for the same service.
3. **Then the apps, with the stores' own payment**, once the website shows that people buy. The server already
   keeps who owns what, so a skin bought in one place works everywhere.

Seeds are never sold, whichever way is chosen. Paddle also refuses virtual currency and games of chance.

## What the owner decides

- Paddle or Stripe Managed Payments (only the owner can open the account: it needs identity and a bank account).
- Whether a skin costs the same in the apps as on the website (recommended: yes).

## Where the numbers come from

- Paddle: <https://www.paddle.com/pricing>, and what it does not sell:
  <https://www.paddle.com/help/start/intro-to-paddle/what-am-i-not-allowed-to-sell-on-paddle>
- Stripe Managed Payments, UK: <https://stripe.com/gb/managed-payments/pricing>
- Apple Small Business Program: <https://developer.apple.com/app-store/small-business-program/>
- Google Play fees: <https://support.google.com/googleplay/android-developer/answer/16954621>
- The CMA's proposal on links out of the apps:
  <https://www.gov.uk/government/news/cma-consults-on-new-requirements-for-apple-and-googles-mobile-platforms>
