# planer-uwr

Program planner for University of Wrocław Computer Science degrees.

## Installation

### Scrap courses
```
python planer-uwr-scraping/scrap.py
```

It may take a while...

### Launch app
Provide `docker-compose.yml` environment variables.

You can use `.env.example` file:

```
set -a
source .env.example
```

No GitHub OAuth application or user account is required. Study plans are saved
locally in the browser that created them. Clearing browser data or switching
browsers can remove access to those plans, so use the JSON export/import buttons
on the home page to make backups or move plans to another browser or device.

Start app:

```
docker-compose up --build
```
