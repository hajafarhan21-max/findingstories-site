# Dubai projects register review

Compares the site's Dubai projects with the Dubai Land Department (DLD) projects register, and lists completed and off-plan projects by the site's developers that are not on the site. It writes a review list only. It never changes a page.

```
npm run dld:projects -- --file=/path/to/projects.csv --source=dld|datadubai --data-through=YYYY-MM-DD
```

Results go to `generated/project-register/` (`review.json` and `candidates.csv`). That folder is ignored by Git because this repository is public.

## Sources

| `--source` | File | Terms | Freshness |
| --- | --- | --- | --- |
| `dld` | The `projects` dataset from https://data.dubai/, downloaded by the owner | Open Data Licence on the dataset page: read it before publishing anything from the file | Set by DLD. The portal refused automated requests on 2 January 2027, so the file must be downloaded by hand |
| `datadubai` | https://raw.githubusercontent.com/datadubai/dubai-real-estate-dld/main/data/projects.csv | CC BY 4.0, credit required | Weekly. The README states the "Data through" date |

Data Dubai is not an official DLD product and holds only part of the register. Use it to find what to check, then confirm with the developer or DLD.

The register has no asking prices, payment plans, photos or unit availability, and covers Dubai only. Do not fill those gaps from Bayut, Property Finder or Reelly unless the owner holds their written permission.

## Before anything is published

1. Confirm the project on the developer's own page.
2. Show the source and date, and credit the register if its data is used.
3. Get Farhan's approval. New listings need a separate go-ahead.
