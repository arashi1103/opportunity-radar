# Opportunity Radar

A free website that collects jobs, fellowships, funded study, grants and expeditions from around the world, scores them against two interest profiles, and updates itself every day.

- **Law & Tech**: technology counsel roles, AI governance, women in tech, psychology, conservation, polar, aviation
- **Earth, Ice & Tech**: geology, glaciers, polar fieldwork, funded PhDs, and work joining earth science with technology (GIS, Google Earth and Maps-type products, satellite data)

Jobs are compared with 4 to 5 years of experience. Adverts asking for 8 or more years are set aside behind a button. Change the range with `experienceYears` in `config/profiles.json`.

Add `#law` or `#earth` to the address to open one side directly.

Matching uses plain rules. There is no AI, account, tracking or paid service. Always confirm eligibility, deadlines and pay on the official page.

## Set up
1. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Open **Actions → Update and publish → Run workflow**.
3. The address appears in the finished run and under **Settings → Pages**.

It then runs daily at about 05:20 Hong Kong time. GitHub may start it late.

## Change what it finds
Edit these files on GitHub and save. The site rebuilds by itself.

| To change | Edit |
|---|---|
| Job titles, topics, weights, budget | `config/profiles.json` |
| Employers and feeds | `config/sources.json` |
| Hand-checked programmes | `data/curated.json` |
| Pay estimates | `data/salaries.json` |
| BN(O) guide | `data/bno.json` |

**Add an employer:** find its job board address. `job-boards.greenhouse.io/acme` means `{"company":"Acme","type":"greenhouse","slug":"acme","brand":2}`. `jobs.lever.co/acme` and `jobs.ashbyhq.com/acme` work the same way. `brand` is 1 to 3; 3 is a household name. Add `"geo":true` for earth or mapping technology employers, so product, data and solutions roles there are included.

**Hand-checked entries** need a fresh look about twice a year. Update `checked` when you do. After a deadline passes, an entry shows as "Closed for now" rather than disappearing.

## How it behaves
- Reads public feeds and job boards slowly, and follows each site's `robots.txt`. Sites that block automated reading are linked, not scraped.
- Stores short summaries and facts, never full articles.
- If a source fails, its earlier listings stay until they expire, and the Sources page shows the failure.
- Unknown cost, deadline or eligibility is shown as unknown.
- Pay order: advert, then company estimate, then field estimate, then "not found".

## Run it yourself
Needs Node.js 20 or later and nothing else.

```
node --test
node src/fetch.mjs
node src/build.mjs
```

Then serve the `dist` folder with any local web server.
