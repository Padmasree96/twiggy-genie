import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from backend.auth import get_current_user, hash_token
from backend.commerce import (
    CANCELLABLE_STATUSES,
    CONFIRMATION_TTL_MINUTES,
    HIGH_VALUE_ORDER_THRESHOLD,
    ORDER_LIFECYCLE,
    apply_dish_filters,
    build_cart_summary,
    calculate_delivery_eta,
    get_next_order_status,
    get_or_create_user_cart,
    parse_allergen_params,
    requires_high_value_confirmation,
    serialize_dish,
    serialize_restaurant,
    validate_cart_for_user,
    validate_dish_for_user,
)
from backend.database import get_db
from backend.models import (
    Cart,
    CartItem,
    Dish,
    Order,
    OrderConfirmation,
    OrderItem,
    Restaurant,
    User,
)
from backend.schemas import (
    CartItemAddRequest,
    CartItemUpdateRequest,
    CartResponse,
    DishResponse,
    EtaResponse,
    OrderItemResponse,
    OrderPreviewRequest,
    OrderPreviewResponse,
    OrderResponse,
    PlaceOrderRequest,
    RestaurantDetailResponse,
    RestaurantResponse,
)

router = APIRouter(prefix="/api", tags=["commerce"])


def _serialize_order(db: Session, order: Order) -> OrderResponse:
    restaurant = db.get(Restaurant, order.restaurant_id)
    created_at = order.created_at
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    return OrderResponse(
        id=order.id,
        restaurant_id=order.restaurant_id,
        restaurant_name=restaurant.name if restaurant else None,
        status=order.status,
        subtotal=order.subtotal,
        delivery_fee=order.delivery_fee,
        total_amount=order.total_amount,
        delivery_address=order.delivery_address,
        eta_minutes=order.eta_minutes,
        created_at=created_at.isoformat(),
        items=[
            OrderItemResponse(
                dish_id=item.dish_id,
                dish_name=item.dish_name,
                quantity=item.quantity,
                unit_price=item.unit_price,
                line_total=item.line_total,
            )
            for item in order.items
        ],
    )


# ---------------------------------------------------------------------------
# Restaurant & Dish APIs
# ---------------------------------------------------------------------------


@router.get("/restaurants", response_model=List[RestaurantResponse])
def list_restaurants(
    city: Optional[str] = Query(default=None),
    cuisine: Optional[str] = Query(default=None),
    min_rating: Optional[float] = Query(default=None, ge=0, le=5),
    is_open: Optional[bool] = Query(default=None),
    q: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(Restaurant)
    if city and city.strip():
        query = query.filter(Restaurant.city.ilike(city.strip()))
    if cuisine and cuisine.strip():
        query = query.filter(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if min_rating is not None:
        query = query.filter(Restaurant.rating >= min_rating)
    if is_open is not None:
        query = query.filter(Restaurant.is_open.is_(is_open))
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        query = query.filter(Restaurant.name.ilike(pattern) | Restaurant.cuisine.ilike(pattern))

    restaurants = query.order_by(Restaurant.rating.desc(), Restaurant.id.asc()).all()
    return [serialize_restaurant(r) for r in restaurants]


@router.get("/restaurants/{restaurant_id}", response_model=RestaurantDetailResponse)
def get_restaurant_detail(
    restaurant_id: str,
    veg_type: Optional[str] = Query(default=None),
    jain_friendly: Optional[bool] = Query(default=None),
    exclude_allergens: Optional[List[str]] = Query(default=None),
    min_spice: Optional[int] = Query(default=None, ge=0, le=5),
    max_spice: Optional[int] = Query(default=None, ge=0, le=5),
    max_price: Optional[int] = Query(default=None, gt=0),
    q: Optional[str] = Query(default=None),
    customer_lat: Optional[float] = Query(default=None, ge=-90, le=90),
    customer_lng: Optional[float] = Query(default=None, ge=-180, le=180),
    db: Session = Depends(get_db),
):
    restaurant = db.get(Restaurant, restaurant_id)
    if restaurant is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Restaurant not found")

    dish_query = (
        db.query(Dish)
        .options(selectinload(Dish.allergens))
        .filter(Dish.restaurant_id == restaurant_id)
    )
    allergens = parse_allergen_params(exclude_allergens)
    dish_query = apply_dish_filters(
        dish_query,
        veg_type=veg_type,
        jain_friendly=jain_friendly,
        exclude_allergens=allergens,
        min_spice=min_spice,
        max_spice=max_spice,
        max_price=max_price,
        search_text=q,
    )
    dishes = dish_query.order_by(Dish.id.asc()).all()

    eta = None
    if customer_lat is not None and customer_lng is not None:
        prep = max((d.prep_minutes for d in dishes), default=20)
        eta = calculate_delivery_eta(restaurant.lat, restaurant.lng, customer_lat, customer_lng, prep)

    data = serialize_restaurant(restaurant)
    data["eta"] = eta
    data["menu"] = [serialize_dish(d) for d in dishes]
    return data


@router.get("/restaurants/{restaurant_id}/menu", response_model=List[DishResponse])
def get_restaurant_menu(
    restaurant_id: str,
    veg_type: Optional[str] = Query(default=None),
    jain_friendly: Optional[bool] = Query(default=None),
    exclude_allergens: Optional[List[str]] = Query(default=None),
    min_spice: Optional[int] = Query(default=None, ge=0, le=5),
    max_spice: Optional[int] = Query(default=None, ge=0, le=5),
    max_price: Optional[int] = Query(default=None, gt=0),
    q: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    if db.get(Restaurant, restaurant_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Restaurant not found")

    query = (
        db.query(Dish)
        .options(selectinload(Dish.allergens))
        .filter(Dish.restaurant_id == restaurant_id)
    )
    query = apply_dish_filters(
        query,
        veg_type=veg_type,
        jain_friendly=jain_friendly,
        exclude_allergens=parse_allergen_params(exclude_allergens),
        min_spice=min_spice,
        max_spice=max_spice,
        max_price=max_price,
        search_text=q,
    )
    dishes = query.order_by(Dish.id.asc()).all()
    return [serialize_dish(d) for d in dishes]


@router.get("/restaurants/{restaurant_id}/eta", response_model=EtaResponse)
def get_restaurant_eta(
    restaurant_id: str,
    customer_lat: float = Query(..., ge=-90, le=90),
    customer_lng: float = Query(..., ge=-180, le=180),
    dish_id: Optional[str] = Query(default=None),
    prep_minutes: Optional[int] = Query(default=None, ge=1, le=180),
    db: Session = Depends(get_db),
):
    restaurant = db.get(Restaurant, restaurant_id)
    if restaurant is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Restaurant not found")

    if prep_minutes is not None:
        prep = prep_minutes
    elif dish_id is not None:
        dish = db.get(Dish, dish_id)
        if dish is None or dish.restaurant_id != restaurant_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Dish not found at this restaurant",
            )
        prep = dish.prep_minutes
    else:
        max_prep = (
            db.query(Dish.prep_minutes)
            .filter(Dish.restaurant_id == restaurant_id)
            .order_by(Dish.prep_minutes.desc())
            .first()
        )
        prep = max_prep[0] if max_prep else 20

    return calculate_delivery_eta(restaurant.lat, restaurant.lng, customer_lat, customer_lng, prep)


@router.get("/dishes", response_model=List[DishResponse])
def search_dishes(
    city: Optional[str] = Query(default=None),
    is_open: Optional[bool] = Query(default=None),
    restaurant_id: Optional[str] = Query(default=None),
    veg_type: Optional[str] = Query(default=None),
    jain_friendly: Optional[bool] = Query(default=None),
    exclude_allergens: Optional[List[str]] = Query(default=None),
    min_spice: Optional[int] = Query(default=None, ge=0, le=5),
    max_spice: Optional[int] = Query(default=None, ge=0, le=5),
    max_price: Optional[int] = Query(default=None, gt=0),
    q: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    query = db.query(Dish).options(selectinload(Dish.allergens)).join(Restaurant)
    if city and city.strip():
        query = query.filter(Restaurant.city.ilike(city.strip()))
    if is_open is not None:
        query = query.filter(Restaurant.is_open.is_(is_open))
    if restaurant_id:
        query = query.filter(Dish.restaurant_id == restaurant_id)

    query = apply_dish_filters(
        query,
        veg_type=veg_type,
        jain_friendly=jain_friendly,
        exclude_allergens=parse_allergen_params(exclude_allergens),
        min_spice=min_spice,
        max_spice=max_spice,
        max_price=max_price,
        search_text=q,
    )
    dishes = query.order_by(Dish.rating.desc(), Dish.price.asc()).limit(limit).all()
    return [serialize_dish(d) for d in dishes]


# ---------------------------------------------------------------------------
# Cart APIs (authenticated user only)
# ---------------------------------------------------------------------------


@router.get("/cart", response_model=CartResponse)
def view_cart(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cart = db.query(Cart).filter(Cart.user_id == current_user.id).first()
    return build_cart_summary(db, cart)


@router.post("/cart/items", response_model=CartResponse, status_code=status.HTTP_201_CREATED)
def add_to_cart(
    payload: CartItemAddRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    dish = db.get(Dish, payload.dish_id)
    if dish is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dish not found")

    restaurant = db.get(Restaurant, dish.restaurant_id)
    if restaurant is None or not restaurant.is_open:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Restaurant is currently closed and cannot accept orders",
        )

    try:
        violations = validate_dish_for_user(db, dish, current_user)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    if violations:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=" ".join(violations),
        )

    cart = get_or_create_user_cart(db, current_user.id)
    if cart.items and cart.restaurant_id and cart.restaurant_id != dish.restaurant_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cart already contains items from another restaurant. Clear your cart first.",
        )

    cart.restaurant_id = dish.restaurant_id
    existing_item = (
        db.query(CartItem)
        .filter(CartItem.cart_id == cart.id, CartItem.dish_id == dish.id)
        .first()
    )
    if existing_item is not None:
        existing_item.quantity += payload.quantity
        existing_item.unit_price = dish.price
    else:
        db.add(
            CartItem(
                cart_id=cart.id,
                dish_id=dish.id,
                quantity=payload.quantity,
                unit_price=dish.price,
            )
        )

    try:
        db.commit()
        db.refresh(cart)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database error while updating cart",
        )

    return build_cart_summary(db, cart)


@router.patch("/cart/items/{dish_id}", response_model=CartResponse)
def update_cart_item(
    dish_id: str,
    payload: CartItemUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cart = db.query(Cart).filter(Cart.user_id == current_user.id).first()
    if cart is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found in cart")

    item = (
        db.query(CartItem)
        .filter(CartItem.cart_id == cart.id, CartItem.dish_id == dish_id)
        .first()
    )
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found in cart")

    if payload.quantity == 0:
        db.delete(item)
        db.flush()
        if not db.query(CartItem).filter(CartItem.cart_id == cart.id).first():
            cart.restaurant_id = None
    else:
        dish = db.get(Dish, dish_id)
        item.quantity = payload.quantity
        if dish is not None:
            item.unit_price = dish.price

    db.commit()
    db.refresh(cart)
    return build_cart_summary(db, cart)


@router.delete("/cart/items/{dish_id}", response_model=CartResponse)
def remove_cart_item(
    dish_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cart = db.query(Cart).filter(Cart.user_id == current_user.id).first()
    if cart is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found in cart")

    item = (
        db.query(CartItem)
        .filter(CartItem.cart_id == cart.id, CartItem.dish_id == dish_id)
        .first()
    )
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found in cart")

    db.delete(item)
    db.flush()
    if not db.query(CartItem).filter(CartItem.cart_id == cart.id).first():
        cart.restaurant_id = None
    db.commit()
    db.refresh(cart)
    return build_cart_summary(db, cart)


@router.delete("/cart", response_model=CartResponse)
def clear_cart(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cart = db.query(Cart).filter(Cart.user_id == current_user.id).first()
    if cart is not None:
        db.query(CartItem).filter(CartItem.cart_id == cart.id).delete()
        cart.restaurant_id = None
        db.commit()
        db.refresh(cart)
    return build_cart_summary(db, cart)


# ---------------------------------------------------------------------------
# Order Preview, Confirmation, Placement, Tracking & Simulator APIs
# ---------------------------------------------------------------------------


@router.post("/orders/preview", response_model=OrderPreviewResponse)
def preview_order(
    payload: OrderPreviewRequest = OrderPreviewRequest(),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cart = db.query(Cart).filter(Cart.user_id == current_user.id).first()
    summary = build_cart_summary(db, cart)
    if not summary["items"]:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cart is empty")

    restaurant = db.get(Restaurant, summary["restaurant_id"])
    if restaurant is None or not restaurant.is_open:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Restaurant is currently closed and cannot accept orders",
        )

    eta = None
    if payload.customer_lat is not None and payload.customer_lng is not None:
        eta = calculate_delivery_eta(
            restaurant.lat,
            restaurant.lng,
            payload.customer_lat,
            payload.customer_lng,
            summary["max_prep_minutes"],
        )

    raw_confirmation_id = f"CFM-{secrets.token_urlsafe(16)}"
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=CONFIRMATION_TTL_MINUTES)

    needs_high_value = requires_high_value_confirmation(summary["grand_total"])
    raw_hv_code: Optional[str] = None
    hv_code_hash: Optional[str] = None
    confirmation_notice: Optional[str] = None
    if needs_high_value:
        raw_hv_code = f"HV-{secrets.token_urlsafe(16)}"
        hv_code_hash = hash_token(raw_hv_code)
        confirmation_notice = (
            f"Order total (₹{summary['grand_total']}) exceeds ₹{HIGH_VALUE_ORDER_THRESHOLD}. "
            "Explicit additional user confirmation is required before placing this order. "
            "Do not auto-approve; ask the user to confirm and pass high_value_confirmation_code to place_order."
        )

    confirmation = OrderConfirmation(
        token_hash=hash_token(raw_confirmation_id),
        user_id=current_user.id,
        cart_id=cart.id,
        total_amount=summary["grand_total"],
        requires_high_value_confirmation=needs_high_value,
        high_value_confirmation_hash=hv_code_hash,
        is_used=False,
        expires_at=expires_at,
    )
    db.add(confirmation)
    db.commit()

    return OrderPreviewResponse(
        confirmation_id=raw_confirmation_id,
        expires_at=expires_at.isoformat(),
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        items=summary["items"],
        subtotal=summary["subtotal"],
        delivery_fee=summary["delivery_fee"],
        total_amount=summary["grand_total"],
        requires_high_value_confirmation=needs_high_value,
        high_value_threshold=HIGH_VALUE_ORDER_THRESHOLD,
        high_value_confirmation_code=raw_hv_code,
        confirmation_notice=confirmation_notice,
        eta=eta,
    )


@router.post("/orders", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
def place_order(
    payload: PlaceOrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    confirmation = (
        db.query(OrderConfirmation)
        .filter(
            OrderConfirmation.token_hash == hash_token(payload.confirmation_id),
            OrderConfirmation.user_id == current_user.id,
        )
        .first()
    )
    if confirmation is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid confirmation ID",
        )
    if confirmation.is_used:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Confirmation ID has already been used",
        )

    expires_at = confirmation.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Confirmation ID has expired",
        )

    cart = (
        db.query(Cart)
        .filter(Cart.id == confirmation.cart_id, Cart.user_id == current_user.id)
        .first()
    )
    summary = build_cart_summary(db, cart)
    if not summary["items"]:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cart is empty")

    restaurant = db.get(Restaurant, summary["restaurant_id"])
    if restaurant is None or not restaurant.is_open:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Restaurant is currently closed and cannot accept orders",
        )

    if summary["grand_total"] != confirmation.total_amount:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cart total changed since preview. Please preview and confirm again.",
        )

    # Re-enforce dietary and allergen guardrails against current DB state and user profile.
    try:
        violations = validate_cart_for_user(db, cart, current_user)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    if violations:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=" ".join(violations),
        )

    # Enforce explicit additional confirmation for totals strictly above ₹2,000.
    needs_high_value = bool(
        confirmation.requires_high_value_confirmation
        or requires_high_value_confirmation(summary["grand_total"])
    )
    if needs_high_value:
        if not confirmation.high_value_confirmation_hash:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Order total (₹{summary['grand_total']}) exceeds ₹{HIGH_VALUE_ORDER_THRESHOLD}. "
                    "Please preview the order again to obtain explicit high-value confirmation."
                ),
            )
        provided_hv_code = (payload.high_value_confirmation_code or "").strip()
        if not provided_hv_code:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"High-value order confirmation required: total ₹{summary['grand_total']} "
                    f"exceeds ₹{HIGH_VALUE_ORDER_THRESHOLD}. Explicit additional user confirmation "
                    "is required via high_value_confirmation_code."
                ),
            )
        if not hmac.compare_digest(hash_token(provided_hv_code), confirmation.high_value_confirmation_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid high-value confirmation code.",
            )

    delivery_address = (
        payload.delivery_address.strip()
        if payload.delivery_address and payload.delivery_address.strip()
        else current_user.delivery_address
    )

    eta_minutes = None
    if payload.customer_lat is not None and payload.customer_lng is not None:
        eta_info = calculate_delivery_eta(
            restaurant.lat,
            restaurant.lng,
            payload.customer_lat,
            payload.customer_lng,
            summary["max_prep_minutes"],
        )
        eta_minutes = eta_info["eta_minutes"]
    else:
        eta_minutes = summary["max_prep_minutes"] + 15

    order_id = f"ORD-{uuid.uuid4().hex[:10].upper()}"
    order = Order(
        id=order_id,
        user_id=current_user.id,
        restaurant_id=restaurant.id,
        status=ORDER_LIFECYCLE[0],  # PLACED
        subtotal=summary["subtotal"],
        delivery_fee=summary["delivery_fee"],
        total_amount=summary["grand_total"],
        delivery_address=delivery_address,
        eta_minutes=eta_minutes,
    )
    try:
        db.add(order)
        db.flush()

        for item in summary["items"]:
            db.add(
                OrderItem(
                    order_id=order.id,
                    dish_id=item["dish_id"],
                    dish_name=item["dish_name"],
                    quantity=item["quantity"],
                    unit_price=item["unit_price"],
                    line_total=item["line_total"],
                )
            )

        confirmation.is_used = True
        db.query(CartItem).filter(CartItem.cart_id == cart.id).delete()
        cart.restaurant_id = None
        db.commit()
        db.refresh(order)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database error while placing order",
        )

    return _serialize_order(db, order)


@router.get("/orders", response_model=List[OrderResponse])
def list_orders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    orders = (
        db.query(Order)
        .options(selectinload(Order.items))
        .filter(Order.user_id == current_user.id)
        .order_by(Order.created_at.desc())
        .all()
    )
    return [_serialize_order(db, o) for o in orders]


@router.get("/orders/{order_id}", response_model=OrderResponse)
def get_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = (
        db.query(Order)
        .options(selectinload(Order.items))
        .filter(Order.id == order_id, Order.user_id == current_user.id)
        .first()
    )
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return _serialize_order(db, order)


@router.post("/orders/{order_id}/cancel", response_model=OrderResponse)
def cancel_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = (
        db.query(Order)
        .options(selectinload(Order.items))
        .filter(Order.id == order_id, Order.user_id == current_user.id)
        .first()
    )
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")

    if order.status not in CANCELLABLE_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Order cannot be cancelled in status '{order.status}'",
        )

    order.status = "CANCELLED"
    db.commit()
    db.refresh(order)
    return _serialize_order(db, order)


@router.post("/orders/{order_id}/advance", response_model=OrderResponse)
def advance_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Order lifecycle simulator: PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED."""
    order = (
        db.query(Order)
        .options(selectinload(Order.items))
        .filter(Order.id == order_id, Order.user_id == current_user.id)
        .first()
    )
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")

    try:
        order.status = get_next_order_status(order.status)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))

    db.commit()
    db.refresh(order)
    return _serialize_order(db, order)
