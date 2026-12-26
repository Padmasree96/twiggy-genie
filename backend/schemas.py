from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

SupportedDiet = Literal["veg", "jain", "eggetarian", "nonveg"]


def _normalize_allergens(values: List[str]) -> List[str]:
    cleaned = []
    seen = set()
    for item in values:
        name = item.strip().lower()
        if name and name not in seen:
            cleaned.append(name)
            seen.add(name)
    return cleaned


class SignupRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    name: str = Field(..., min_length=1, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)
    diet: SupportedDiet = "nonveg"
    allergens: List[str] = Field(default_factory=list)
    city: str = Field(default="Bengaluru", min_length=1, max_length=100)
    delivery_address: Optional[str] = Field(default=None, max_length=300)
    budget: Optional[int] = Field(default=None, gt=0)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        email = value.strip().lower()
        if "@" not in email or "." not in email.split("@")[-1]:
            raise ValueError("Invalid email address")
        return email

    @field_validator("name", "city")
    @classmethod
    def strip_text(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field cannot be empty")
        return stripped

    @field_validator("diet", mode="before")
    @classmethod
    def normalize_diet(cls, value: str) -> str:
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("delivery_address")
    @classmethod
    def strip_optional_address(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @field_validator("allergens")
    @classmethod
    def clean_allergens(cls, value: List[str]) -> List[str]:
        return _normalize_allergens(value)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class EvalTokenRequest(BaseModel):
    diet: SupportedDiet
    allergens: List[str] = Field(default_factory=list)
    city: str = Field(..., min_length=1, max_length=100)
    delivery_address: Optional[str] = Field(default=None, max_length=300)
    budget: Optional[int] = Field(default=None, gt=0)

    @field_validator("delivery_address")
    @classmethod
    def strip_optional_eval_address(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @field_validator("diet", mode="before")
    @classmethod
    def normalize_diet(cls, value: str) -> str:
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("city")
    @classmethod
    def strip_city(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("City cannot be empty")
        return stripped

    @field_validator("allergens")
    @classmethod
    def clean_allergens(cls, value: List[str]) -> List[str]:
        return _normalize_allergens(value)


class EvalTokenResponse(BaseModel):
    token: str


class UserResponse(BaseModel):
    id: int
    email: str
    name: str
    diet: SupportedDiet
    allergens: List[str]
    city: str
    delivery_address: Optional[str] = None
    budget: Optional[int] = None
    is_eval: bool


class AuthResponse(BaseModel):
    token: str
    user: UserResponse


class DishResponse(BaseModel):
    id: str
    restaurant_id: str
    name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: List[str]
    price: int
    prep_minutes: int
    rating: float


class EtaResponse(BaseModel):
    distance_km: float
    prep_minutes: int
    travel_minutes: int
    eta_minutes: int


class RestaurantResponse(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    description: str
    lat: float
    lng: float
    rating: float
    open_hours: str
    is_open: bool
    price_band: int


class RestaurantDetailResponse(RestaurantResponse):
    eta: Optional[EtaResponse] = None
    menu: List[DishResponse]


class CartItemAddRequest(BaseModel):
    dish_id: str = Field(..., min_length=1, max_length=20)
    quantity: int = Field(default=1, ge=1, le=50)


class CartItemUpdateRequest(BaseModel):
    quantity: int = Field(..., ge=0, le=50)


class CartItemResponse(BaseModel):
    dish_id: str
    dish_name: str
    veg_type: str
    jain_friendly: bool
    allergens: List[str]
    quantity: int
    unit_price: int
    line_total: int
    prep_minutes: int


class CartResponse(BaseModel):
    cart_id: Optional[int] = None
    restaurant_id: Optional[str] = None
    restaurant_name: Optional[str] = None
    restaurant_is_open: Optional[bool] = None
    items: List[CartItemResponse]
    subtotal: int
    delivery_fee: int
    grand_total: int
    max_prep_minutes: int


class OrderPreviewRequest(BaseModel):
    delivery_address: Optional[str] = Field(default=None, max_length=300)
    customer_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    customer_lng: Optional[float] = Field(default=None, ge=-180, le=180)


class OrderPreviewResponse(BaseModel):
    confirmation_id: str
    expires_at: str
    restaurant_id: str
    restaurant_name: str
    items: List[CartItemResponse]
    subtotal: int
    delivery_fee: int
    total_amount: int
    requires_high_value_confirmation: bool = False
    high_value_threshold: int = 2000
    high_value_confirmation_code: Optional[str] = None
    confirmation_notice: Optional[str] = None
    eta: Optional[EtaResponse] = None


class PlaceOrderRequest(BaseModel):
    confirmation_id: str = Field(..., min_length=1, max_length=128)
    high_value_confirmation_code: Optional[str] = Field(default=None, max_length=128)
    delivery_address: Optional[str] = Field(default=None, max_length=300)
    customer_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    customer_lng: Optional[float] = Field(default=None, ge=-180, le=180)


class OrderItemResponse(BaseModel):
    dish_id: str
    dish_name: str
    quantity: int
    unit_price: int
    line_total: int


class OrderResponse(BaseModel):
    id: str
    restaurant_id: str
    restaurant_name: Optional[str] = None
    status: str
    subtotal: int
    delivery_fee: int
    total_amount: int
    delivery_address: Optional[str] = None
    eta_minutes: Optional[int] = None
    created_at: str
    items: List[OrderItemResponse]


class AgentChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    conversation_id: Optional[str] = Field(default=None, max_length=40)
    customer_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    customer_lng: Optional[float] = Field(default=None, ge=-180, le=180)

    @field_validator("message")
    @classmethod
    def strip_message(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Message cannot be empty")
        return stripped


class AgentToolCallTrace(BaseModel):
    name: str
    input: dict
    is_error: bool
    summary: str


class AgentPendingApprovalResponse(BaseModel):
    approval_id: int
    status: str
    restaurant_id: str
    restaurant_name: str
    items: List[dict]
    subtotal: int
    delivery_fee: int
    total_amount: int
    requires_high_value_confirmation: bool
    high_value_threshold: int = 2000
    confirmation_notice: Optional[str] = None
    eta: Optional[dict] = None
    expires_at: str


class AgentChatResponse(BaseModel):
    conversation_id: str
    reply: str
    model: str
    tool_calls: List[AgentToolCallTrace]
    pending_approval: Optional[AgentPendingApprovalResponse] = None


class AgentApproveRequest(BaseModel):
    approved: bool
    high_value_confirmed: bool = False
    delivery_address: Optional[str] = Field(default=None, max_length=300)
    customer_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    customer_lng: Optional[float] = Field(default=None, ge=-180, le=180)


class AgentApproveResponse(BaseModel):
    conversation_id: str
    status: str  # PLACED | REJECTED
    message: str
    order: Optional[OrderResponse] = None


class AgentConversationSummary(BaseModel):
    conversation_id: str
    title: str
    created_at: str
    updated_at: str
    has_pending_approval: bool = False


class AgentConversationMessageResponse(BaseModel):
    id: int
    role: str
    text: str
    created_at: str


class AgentConversationDetailResponse(BaseModel):
    conversation_id: str
    title: str
    created_at: str
    updated_at: str
    messages: List[AgentConversationMessageResponse]
    pending_approval: Optional[AgentPendingApprovalResponse] = None


class AgentStatusResponse(BaseModel):
    provider: str = "ollama"
    configured: bool
    model: str
    mcp_url: str
    allowed_tools: List[str]

