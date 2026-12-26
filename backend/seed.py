import argparse
import json
import sys
from pathlib import Path

from backend import database
from backend.models import Dish, DishAllergen, Restaurant

DEFAULT_DATASET_DIR = Path(r"C:\Users\Admin\Downloads\twiggy_genie_v1")


def get_database_target() -> dict:
    """Return non-secret connection target metadata (never credentials or full URL)."""
    url = database.engine.url
    return {
        "dialect": database.engine.dialect.name,
        "host": url.host,
        "database": url.database,
    }


def load_json_file(path: Path) -> list:
    if not path.exists():
        raise FileNotFoundError(f"Dataset file not found: {path}")
    with path.open("r", encoding="utf-8") as file:
        data = json.load(file)
    if not isinstance(data, list):
        raise ValueError(f"Expected JSON array in {path}")
    return data


def seed_database(
    dataset_dir: Path = DEFAULT_DATASET_DIR,
    require_postgres: bool = False,
) -> dict:
    """Import restaurants, dishes, and dish_allergens from dataset JSON files.

    Read-only on the dataset folder and safe to re-run (idempotent).
    """
    target = get_database_target()
    if require_postgres and target["dialect"] != "postgresql":
        print(
            f"ERROR: --require-postgres was supplied, but active database dialect is "
            f"'{target['dialect']}' (database='{target['database']}'). "
            "Set DATABASE_URL to your Neon PostgreSQL URL and retry. "
            "No tables were created and no data was modified.",
            file=sys.stderr,
        )
        raise SystemExit(1)

    print(
        f"Seeding target -> dialect={target['dialect']} | "
        f"host={target['host'] or 'local'} | database={target['database']}"
    )

    database.init_db()
    restaurants_data = load_json_file(dataset_dir / "restaurants.json")
    dishes_data = load_json_file(dataset_dir / "dishes.json")

    db = database.SessionLocal()
    try:
        # Prefetch existing IDs in two queries so remote PostgreSQL seeding is fast and idempotent.
        existing_restaurant_ids = {row[0] for row in db.query(Restaurant.id).all()}
        restaurants_to_add = []
        for row in restaurants_data:
            if row["id"] not in existing_restaurant_ids:
                restaurants_to_add.append(
                    Restaurant(
                        id=row["id"],
                        name=row["name"],
                        city=row["city"],
                        cuisine=row["cuisine"],
                        description=row.get("description", ""),
                        lat=float(row["lat"]),
                        lng=float(row["lng"]),
                        rating=float(row["rating"]),
                        open_hours=row["open_hours"],
                        is_open=bool(row["is_open"]),
                        price_band=int(row["price_band"]),
                    )
                )
                existing_restaurant_ids.add(row["id"])
        if restaurants_to_add:
            db.add_all(restaurants_to_add)
            db.flush()
        restaurants_added = len(restaurants_to_add)

        existing_dish_ids = {row[0] for row in db.query(Dish.id).all()}
        dishes_to_add = []
        allergens_to_add = []
        for row in dishes_data:
            if row["id"] not in existing_dish_ids:
                dishes_to_add.append(
                    Dish(
                        id=row["id"],
                        restaurant_id=row["restaurant_id"],
                        name=row["name"],
                        veg_type=row["veg_type"],
                        jain_friendly=bool(row["jain_friendly"]),
                        spice_level=int(row["spice_level"]),
                        price=int(row["price"]),
                        prep_minutes=int(row["prep_minutes"]),
                        rating=float(row["rating"]),
                    )
                )
                existing_dish_ids.add(row["id"])

                # Store deduplicated lowercase allergens in dish_allergens
                seen_allergens = set()
                for allergen in row.get("allergens", []):
                    normalized = allergen.strip().lower()
                    if normalized and normalized not in seen_allergens:
                        allergens_to_add.append(DishAllergen(dish_id=row["id"], allergen=normalized))
                        seen_allergens.add(normalized)
        if dishes_to_add:
            db.add_all(dishes_to_add)
            db.flush()
        if allergens_to_add:
            db.add_all(allergens_to_add)
        dishes_added = len(dishes_to_add)
        allergens_added = len(allergens_to_add)

        db.commit()
        return {
            "database_target": target,
            "restaurants_added": restaurants_added,
            "dishes_added": dishes_added,
            "allergens_added": allergens_added,
            "restaurants_total": db.query(Restaurant).count(),
            "dishes_total": db.query(Dish).count(),
            "allergens_total": db.query(DishAllergen).count(),
        }
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Seed Twiggy Genie restaurants, dishes, and allergens."
    )
    parser.add_argument(
        "--require-postgres",
        action="store_true",
        help="Abort without modifying data if active DATABASE_URL is not PostgreSQL.",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    summary = seed_database(require_postgres=args.require_postgres)
    print("Seed complete:", json.dumps(summary, indent=2))
