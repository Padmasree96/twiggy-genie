from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from backend.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    name = Column(String(120), nullable=False)
    password_hash = Column(String(255), nullable=False)
    diet = Column(String(20), nullable=False, default="nonveg")
    allergens = Column(Text, nullable=False, default="[]")  # JSON array string
    city = Column(String(100), nullable=False, default="Bengaluru")
    delivery_address = Column(Text, nullable=True)
    budget = Column(Integer, nullable=True)
    is_eval = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    tokens = relationship("AuthToken", back_populates="user", cascade="all, delete-orphan")
    cart = relationship("Cart", back_populates="user", uselist=False, cascade="all, delete-orphan")
    orders = relationship("Order", back_populates="user", cascade="all, delete-orphan")
    confirmations = relationship(
        "OrderConfirmation", back_populates="user", cascade="all, delete-orphan"
    )
    conversations = relationship(
        "AgentConversation", back_populates="user", cascade="all, delete-orphan"
    )


class AuthToken(Base):
    __tablename__ = "auth_tokens"

    id = Column(Integer, primary_key=True, autoincrement=True)
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    is_revoked = Column(Boolean, nullable=False, default=False)

    user = relationship("User", back_populates="tokens")


class Restaurant(Base):
    __tablename__ = "restaurants"

    id = Column(String(20), primary_key=True)  # Preserve R001..R120
    name = Column(String(200), nullable=False)
    city = Column(String(100), nullable=False, index=True)
    cuisine = Column(String(100), nullable=False, index=True)
    description = Column(Text, nullable=False, default="")
    lat = Column(Float, nullable=False)
    lng = Column(Float, nullable=False)
    rating = Column(Float, nullable=False)
    open_hours = Column(String(50), nullable=False)
    is_open = Column(Boolean, nullable=False, default=True, index=True)
    price_band = Column(Integer, nullable=False)

    dishes = relationship("Dish", back_populates="restaurant", cascade="all, delete-orphan")

    __table_args__ = (Index("ix_restaurants_city_open", "city", "is_open"),)


class Dish(Base):
    __tablename__ = "dishes"

    id = Column(String(20), primary_key=True)  # Preserve D0001..D3000
    restaurant_id = Column(
        String(20), ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # No UNIQUE(restaurant_id, name): dataset contains distinct dish IDs sharing a name.
    name = Column(String(200), nullable=False, index=True)
    veg_type = Column(String(20), nullable=False, index=True)  # veg, egg, nonveg
    jain_friendly = Column(Boolean, nullable=False, default=False, index=True)
    spice_level = Column(Integer, nullable=False)
    price = Column(Integer, nullable=False, index=True)
    prep_minutes = Column(Integer, nullable=False)
    rating = Column(Float, nullable=False)

    restaurant = relationship("Restaurant", back_populates="dishes")
    allergens = relationship(
        "DishAllergen", back_populates="dish", cascade="all, delete-orphan"
    )

    __table_args__ = (
        Index("ix_dishes_filter", "restaurant_id", "veg_type", "jain_friendly", "price"),
    )


class DishAllergen(Base):
    __tablename__ = "dish_allergens"

    dish_id = Column(
        String(20), ForeignKey("dishes.id", ondelete="CASCADE"), primary_key=True
    )
    allergen = Column(String(50), primary_key=True, index=True)

    dish = relationship("Dish", back_populates="allergens")

    __table_args__ = (Index("ix_dish_allergens_allergen_dish", "allergen", "dish_id"),)


class Cart(Base):
    __tablename__ = "carts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    restaurant_id = Column(String(20), ForeignKey("restaurants.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    user = relationship("User", back_populates="cart")
    items = relationship("CartItem", back_populates="cart", cascade="all, delete-orphan")


class CartItem(Base):
    __tablename__ = "cart_items"

    id = Column(Integer, primary_key=True, autoincrement=True)
    cart_id = Column(
        Integer, ForeignKey("carts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    dish_id = Column(String(20), ForeignKey("dishes.id"), nullable=False, index=True)
    quantity = Column(Integer, nullable=False, default=1)
    unit_price = Column(Integer, nullable=False)

    cart = relationship("Cart", back_populates="items")
    dish = relationship("Dish")

    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_cart_items_quantity_positive"),
        UniqueConstraint("cart_id", "dish_id", name="uq_cart_items_cart_dish"),
    )


class Order(Base):
    __tablename__ = "orders"

    id = Column(String(40), primary_key=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    restaurant_id = Column(String(20), ForeignKey("restaurants.id"), nullable=False, index=True)
    status = Column(String(30), nullable=False, default="pending")
    subtotal = Column(Integer, nullable=False)
    delivery_fee = Column(Integer, nullable=False, default=0)
    total_amount = Column(Integer, nullable=False)
    delivery_address = Column(Text, nullable=True)
    eta_minutes = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    user = relationship("User", back_populates="orders")
    items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")


class OrderItem(Base):
    __tablename__ = "order_items"

    id = Column(Integer, primary_key=True, autoincrement=True)
    order_id = Column(
        String(40), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    dish_id = Column(String(20), ForeignKey("dishes.id"), nullable=False)
    dish_name = Column(String(200), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Integer, nullable=False)
    line_total = Column(Integer, nullable=False)

    order = relationship("Order", back_populates="items")

    __table_args__ = (CheckConstraint("quantity > 0", name="ck_order_items_quantity_positive"),)


class OrderConfirmation(Base):
    __tablename__ = "order_confirmations"

    id = Column(Integer, primary_key=True, autoincrement=True)
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    cart_id = Column(
        Integer, ForeignKey("carts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    total_amount = Column(Integer, nullable=False)
    requires_high_value_confirmation = Column(Boolean, nullable=False, default=False)
    high_value_confirmation_hash = Column(String(64), nullable=True)
    is_used = Column(Boolean, nullable=False, default=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    user = relationship("User", back_populates="confirmations")


class AgentConversation(Base):
    __tablename__ = "agent_conversations"

    id = Column(String(40), primary_key=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title = Column(String(160), nullable=False, default="New conversation")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    user = relationship("User", back_populates="conversations")
    messages = relationship(
        "AgentMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="AgentMessage.id.asc()",
    )
    approvals = relationship(
        "AgentPendingApproval",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="AgentPendingApproval.id.asc()",
    )


class AgentMessage(Base):
    __tablename__ = "agent_messages"

    id = Column(Integer, primary_key=True, autoincrement=True)
    conversation_id = Column(
        String(40),
        ForeignKey("agent_conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role = Column(String(20), nullable=False)  # user | assistant
    content_json = Column(Text, nullable=False)  # JSON-encoded message content / tool calls
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    conversation = relationship("AgentConversation", back_populates="messages")


class AgentPendingApproval(Base):
    __tablename__ = "agent_pending_approvals"

    id = Column(Integer, primary_key=True, autoincrement=True)
    conversation_id = Column(
        String(40),
        ForeignKey("agent_conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    confirmation_id = Column(String(128), nullable=True)  # Cleared once resolved/superseded
    high_value_confirmation_code = Column(String(128), nullable=True)  # Cleared once resolved/superseded
    restaurant_id = Column(String(20), nullable=False)
    restaurant_name = Column(String(200), nullable=False)
    summary_json = Column(Text, nullable=False)  # JSON preview summary (without secret codes)
    total_amount = Column(Integer, nullable=False)
    requires_high_value_confirmation = Column(Boolean, nullable=False, default=False)
    status = Column(String(20), nullable=False, default="pending")  # pending | approved | rejected | superseded
    expires_at = Column(String(64), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    conversation = relationship("AgentConversation", back_populates="approvals")
