from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.entities import UserRole
from app.utils.security import normalize_text, validate_password_strength


class _StrictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class BootstrapStatusResponse(BaseModel):
    needs_bootstrap: bool
    auth_mode: str
    cognito_enabled: bool
    guest_preview_enabled: bool = True


class BootstrapRequest(_StrictRequest):
    organization_name: str = Field(min_length=2, max_length=160)
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    load_sample_data: bool = True

    @field_validator("organization_name", "full_name")
    @classmethod
    def clean_names(cls, v: str) -> str:
        cleaned = normalize_text(v)
        if len(cleaned) < 2:
            raise ValueError("Must contain at least 2 valid characters.")
        return cleaned

    @field_validator("password")
    @classmethod
    def strong_password(cls, v: str) -> str:
        return validate_password_strength(v)


class LoginRequest(_StrictRequest):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RegisterRequest(_StrictRequest):
    organization_name: str = Field(min_length=2, max_length=160)
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    load_sample_data: bool = False

    @field_validator("organization_name", "full_name")
    @classmethod
    def clean_names(cls, v: str) -> str:
        cleaned = normalize_text(v)
        if len(cleaned) < 2:
            raise ValueError("Must contain at least 2 valid characters.")
        return cleaned

    @field_validator("password")
    @classmethod
    def strong_password(cls, v: str) -> str:
        return validate_password_strength(v)


class PasswordResetRequest(_StrictRequest):
    email: EmailStr


class PasswordResetConfirm(_StrictRequest):
    email: EmailStr
    reset_token: str = Field(min_length=8, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, v: str) -> str:
        return validate_password_strength(v)


class ChangePasswordRequest(_StrictRequest):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, v: str) -> str:
        return validate_password_strength(v)


class ProfileUpdateRequest(_StrictRequest):
    full_name: str = Field(min_length=2, max_length=160)
    notify_on_critical: bool = True

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = normalize_text(v)
        if len(cleaned) < 2:
            raise ValueError("Full name must contain at least 2 valid characters.")
        return cleaned


class UserCreateAdminRequest(_StrictRequest):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=160)
    password: str = Field(min_length=8, max_length=128)
    role: UserRole
    store_id: Optional[UUID] = None

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = normalize_text(v)
        if len(cleaned) < 2:
            raise ValueError("Full name must contain at least 2 valid characters.")
        return cleaned

    @field_validator("password")
    @classmethod
    def strong_password(cls, v: str) -> str:
        return validate_password_strength(v)


class UserUpdateAdminRequest(_StrictRequest):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    role: Optional[UserRole] = None
    store_id: Optional[UUID] = None
    is_active: Optional[bool] = None

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = normalize_text(v)
        if len(cleaned) < 2:
            raise ValueError("Full name must contain at least 2 valid characters.")
        return cleaned


class UserResponse(BaseModel):
    id: UUID
    organization_id: UUID
    organization_name: str
    store_id: Optional[UUID] = None
    email: str
    full_name: str
    role: UserRole
    is_active: bool
    notify_on_critical: bool
    last_login_at: Optional[datetime] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
