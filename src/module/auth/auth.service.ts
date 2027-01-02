import status from "http-status";
import AppError from "../../errorHelpers/appError";
import { UserStatus } from "../../generated/prisma/client";
import { auth } from "../../lib/auth";
import { prisma } from "../../lib/prisma";
import { tokenUtils } from "../../utils/token";
import { IRequestUser } from "../../interfaces/requestUser.interface";
import { jwtUtils } from "../../utils/jwt";
import { envVars } from "../../config/env";
import { JwtPayload } from "jsonwebtoken";
import ms, { StringValue } from "ms";
import crypto from "crypto";
import { redisService } from "../../lib/redis";
import { IChangePasswordPayload, ILoginUserPayload, IRegisterPatientPayload } from "./auth.interface";

const OAUTH_CODE_TTL_SECONDS = 60;
const getOAuthCodeKey = (code: string) => `oauth_code:${code}`;

interface IGoogleOAuthTokens {
    accessToken: string;
    refreshToken: string;
    sessionToken: string;
}



const registerPatient = async (payload: IRegisterPatientPayload) => {
    const { name, email, password } = payload
    const normalizedEmail = email.trim().toLowerCase()

    const existingUser = await prisma.user.findUnique({
        where: {
            email: normalizedEmail,
        },
        select: {
            id: true,
        },
    })

    if (existingUser) {
        throw new AppError(status.CONFLICT, "An account with this email already exists. Please sign in instead.")
    }

    const data = await auth.api.signUpEmail({
        body: {
            name: name.trim(),
            email: normalizedEmail,
            password
        }
    })

    if (!data.user) {

        throw new AppError(status.BAD_REQUEST, "Failed to register patient")

    }

    try {

        const patient = await prisma.$transaction(async (tx) => {

            const patientTx = await tx.patient.create({
                data: {
                    userId: data.user.id,
                },
                include: { user: true },
            })

            return patientTx
        })

        const accessToken = tokenUtils.getAccessToken({
            userId: data.user.id,
            role: data.user.role,
            name: data.user.name,
            email: data.user.email,
            status: data.user.status,
            isDeleted: Boolean(data.user.deletedAt),
            emailVerified: data.user.emailVerified
        })

        const refreshToken = tokenUtils.getRefreshToken({
            userId: data.user.id,
            role: data.user.role,
            name: data.user.name,
            email: data.user.email,
            status: data.user.status,
            isDeleted: Boolean(data.user.deletedAt),
            emailVerified: data.user.emailVerified
        })


        return {
            ...data,
            user: {
                ...data.user,
                isDeleted: Boolean(data.user.deletedAt),
            },
            accessToken,
            refreshToken,
            patient
        }

    } catch (error) {
        console.log(error);

        await prisma.user.delete({
            where: {
                id: data.user.id
            }
        }).catch(() => {})

        throw error;
    }


}



const loginUser = async (payload: ILoginUserPayload) => {
    const { email, password } = payload

    const data = await auth.api.signInEmail({
        body: {
            email,
            password
        }
    })

    if (data.user.status === UserStatus.BLOCKED) {

        throw new AppError(status.FORBIDDEN, "User is blocked")
    }

    if (data.user.deletedAt || data.user.status === UserStatus.DELETED) {
        throw new AppError(status.NOT_FOUND, "User is deleted")

    }

    if (data.user.needPasswordChange && data.user.emailVerified) {
        try {
            await auth.api.requestPasswordResetEmailOTP({
                body: {
                    email: data.user.email,
                },
            });
        } catch (emailError) {
            console.error("Failed to send password reset OTP on login:", emailError);
        }
    }



    const accessToken = tokenUtils.getAccessToken({
        userId: data.user.id,
        role: data.user.role,
        name: data.user.name,
        email: data.user.email,
        status: data.user.status,
        isDeleted: Boolean(data.user.deletedAt),
        emailVerified: data.user.emailVerified
    })

    const refreshToken = tokenUtils.getRefreshToken({
        userId: data.user.id,
        role: data.user.role,
        name: data.user.name,
        email: data.user.email,
        status: data.user.status,
        isDeleted: Boolean(data.user.deletedAt),
        emailVerified: data.user.emailVerified
    })



    return {
        ...data,
        user: {
            ...data.user,
            isDeleted: Boolean(data.user.deletedAt),
        },
        accessToken,
        refreshToken
    }
}

const getMe = async (user: IRequestUser) => {

    const isUserExists = await prisma.user.findUnique({
        where: {
            id: user.userId
        },
        include: {
            patient: {
                include: {
                    user: true,
                    appointments: true,
                    reviews: true,
                    prescriptions: true,
                    medicalReports: true,
                    patientHealthData: true
                }
            },
            doctor: {
                include: {
                    user: true,
                    specialties: true,
                    appointments: true,
                    reviews: true,
                    prescriptions: true
                }
            },
            admin: {
                include: {
                    user: true,
                },
            }
        }
    })

    if (!isUserExists) {
        throw new AppError(status.NOT_FOUND, "user not found")
    }

    return isUserExists;

}


const getNewToken = async (refreshToken: string, sessionToken: string) => {

    if (!refreshToken) {
        throw new AppError(status.UNAUTHORIZED, "refresh token is missing")
    }

    if (!sessionToken) {
        throw new AppError(status.UNAUTHORIZED, "session token is missing")
    }

    let decodedSessionToken: string;
    try {
        decodedSessionToken = decodeURIComponent(sessionToken);
    } catch {
        decodedSessionToken = sessionToken;
    }

    const rawSessionToken = decodedSessionToken.includes(".")
        ? decodedSessionToken.split(".")[0]
        : decodedSessionToken;

    const isSessionTokenExists = await prisma.session.findFirst({
        where: {
            token: {
                in: Array.from(new Set([sessionToken, decodedSessionToken, rawSessionToken])),
            },
            expiresAt: {
                gt: new Date(),
            },
        },
        include: {
            user: {
                select: {
                    id: true,
                    role: true,
                    name: true,
                    email: true,
                    status: true,
                    deletedAt: true,
                    emailVerified: true,
                },
            },
        },
    })

    if (!isSessionTokenExists || !isSessionTokenExists.user) {
        throw new AppError(status.UNAUTHORIZED, "invalid or expired session token")
    }

    if (
        isSessionTokenExists.user.deletedAt
        || isSessionTokenExists.user.status === UserStatus.DELETED
        || isSessionTokenExists.user.status === UserStatus.BLOCKED
    ) {
        throw new AppError(status.UNAUTHORIZED, "invalid session token")
    }

    const verifiedRefreshToken = jwtUtils.verifyToken(refreshToken, envVars.REFRESH_TOKEN_SECRET)

    if (!verifiedRefreshToken.success || !verifiedRefreshToken.data) {
        throw new AppError(status.UNAUTHORIZED, "invalid refresh token")
    }

    const data = verifiedRefreshToken.data as JwtPayload
    const refreshUserId = data.userId ?? data.id

    if (!refreshUserId || refreshUserId !== isSessionTokenExists.user.id) {
        throw new AppError(status.UNAUTHORIZED, "invalid refresh token")
    }

    const tokenPayload = {
        userId: isSessionTokenExists.user.id,
        role: isSessionTokenExists.user.role,
        name: isSessionTokenExists.user.name,
        email: isSessionTokenExists.user.email,
        status: isSessionTokenExists.user.status,
        isDeleted: Boolean(isSessionTokenExists.user.deletedAt),
        emailVerified: isSessionTokenExists.user.emailVerified,
    }

    const newAccessToken = tokenUtils.getAccessToken(tokenPayload)
    const newRefreshToken = tokenUtils.getRefreshToken(tokenPayload)

    const updatedSession = await prisma.session.update({
        where: {
            id: isSessionTokenExists.id
        },
        data: {
            expiresAt: new Date(Date.now() + ms(envVars.BETTER_AUTH_SESSION_TOKEN_EXPIRES_IN as StringValue))
        }
    })


    return {
        newAccessToken,
        newRefreshToken,
        sessionToken: updatedSession.token
    }

}


const changePassword = async (payload: IChangePasswordPayload, sessionToken: string) => {
    const session = await auth.api.getSession({
        headers: new Headers({
            Authorization: `Bearer ${sessionToken}`
        })
    })

    if (!session) {
        throw new AppError(status.UNAUTHORIZED, "invalid session token")
    }

    if (session.user.deletedAt || session.user.status === UserStatus.DELETED) {
        throw new AppError(status.UNAUTHORIZED, "invalid session token")
    }

    const { currentPassword, newPassword } = payload

    const result = await auth.api.changePassword({
        body: {
            currentPassword,
            newPassword,
            revokeOtherSessions: true

        },
        headers: new Headers({
            Authorization: `Bearer ${sessionToken}`
        })
    })


    if(session.user.needPasswordChange) {
        await prisma.user.update({
            where:{
                id:session.user.id
            },
            data:{
                needPasswordChange:false
            }
        })
    }


    const accessToken = tokenUtils.getAccessToken({
        userId: session.user.id,
        role: session.user.role,
        name: session.user.name,
        email: session.user.email,
        status: session.user.status,
        isDeleted: Boolean(session.user.deletedAt),
        emailVerified: session.user.emailVerified
    })

    const refreshToken = tokenUtils.getRefreshToken({
        userId: session.user.id,
        role: session.user.role,
        name: session.user.name,
        email: session.user.email,
        status: session.user.status,
        isDeleted: Boolean(session.user.deletedAt),
        emailVerified: session.user.emailVerified
    })





    return {
        accessToken,
        refreshToken,
        ...result
    }
}


const logoutUser = async (sessionToken: string) => {

    const result = await auth.api.signOut({
        headers: new Headers({
            Authorization: `Bearer ${sessionToken}`
        })

    })


    return result
}

const verifyEmail = async (email:string,otp:string) => {

    const result = await auth.api.verifyEmailOTP({
        body:{
            email,otp
        }
    })

    if(result.status && !result.user.emailVerified) {
        await prisma.user.update({
            where:{
                email
            },
            data:{
                emailVerified:true
            }
        })
    }

    const accessToken = tokenUtils.getAccessToken({
        userId: result.user.id,
        role: result.user.role,
        name: result.user.name,
        email: result.user.email,
        status: result.user.status,
        isDeleted: Boolean(result.user.deletedAt),
        emailVerified: true,
    })

    const refreshToken = tokenUtils.getRefreshToken({
        userId: result.user.id,
        role: result.user.role,
        name: result.user.name,
        email: result.user.email,
        status: result.user.status,
        isDeleted: Boolean(result.user.deletedAt),
        emailVerified: true,
    })

    return {
        ...result,
        accessToken,
        refreshToken,
    }
}

const resendVerificationOtp = async (email: string) => {
    const normalizedEmail = email.trim().toLowerCase()

    const user = await prisma.user.findUnique({
        where: {
            email: normalizedEmail,
        },
    })

    if (!user || user.deletedAt || user.status === UserStatus.DELETED) {
        throw new AppError(status.NOT_FOUND, "User not found")
    }

    if (user.emailVerified) {
        throw new AppError(status.BAD_REQUEST, "Email is already verified")
    }

    await auth.api.sendVerificationOTP({
        body: {
            email: normalizedEmail,
            type: "email-verification",
        },
    })
}


const forgetPassword = async (email:string) => {

    const isUserExists= await prisma.user.findUnique({
        where:{
            email
        }
    })

    if (!isUserExists) {
        throw new AppError(status.NOT_FOUND,"user not found")
    }

    if(!isUserExists.emailVerified) {
        throw new AppError(status.BAD_REQUEST,"email not verified")
    }

    if (isUserExists.deletedAt || isUserExists.status === UserStatus.DELETED) {

        throw new AppError(status.NOT_FOUND,"user not found")
    }

    await auth.api.requestPasswordResetEmailOTP({
        body:{
            email
        }
    })



}



const resetPassword = async (email:string,otp:string,newPassword:string) => {

    const isUserExists= await prisma.user.findUnique({
        where:{
            email
        }
    })

    if (!isUserExists) {
        throw new AppError(status.NOT_FOUND,"user not found")
    }

    if(!isUserExists.emailVerified) {
        throw new AppError(status.BAD_REQUEST,"email not verified")
    }

    if (isUserExists.deletedAt || isUserExists.status === UserStatus.DELETED) {

        throw new AppError(status.NOT_FOUND,"user not found")
    }

    await auth.api.resetPasswordEmailOTP({
        body:{
            email,
            otp,
            password:newPassword
        }
    })


    if (isUserExists.needPasswordChange) {
        await prisma.user.update({
            where: {
                id: isUserExists.id
            },
            data: {
                needPasswordChange: false
            }
        })
    }

    await prisma.session.deleteMany({
        where:{
            userId:isUserExists.id
        }
    })

}


// eslint-disable-next-line @typescript-eslint/no-explicit-any
const googleLoginSuccess = async (session: Record<string, any>, fallbackSessionToken?: string) => {

    const isPatientExists = await prisma.patient.findUnique({
        where: {
            userId: session.user.id
        }
    })

    if (!isPatientExists) {
        await prisma.patient.create({
            data: {
                userId: session.user.id,
            }
        })
    }

    const accessToken = tokenUtils.getAccessToken({
        userId: session.user.id,
        role: session.user.role,
        name: session.user.name,
        email: session.user.email,
        status: session.user.status,
        isDeleted: Boolean(session.user.deletedAt),
        emailVerified: session.user.emailVerified,
    })

    const refreshToken = tokenUtils.getRefreshToken({
        userId: session.user.id,
        role: session.user.role,
        name: session.user.name,
        email: session.user.email,
        status: session.user.status,
        isDeleted: Boolean(session.user.deletedAt),
        emailVerified: session.user.emailVerified,
    })

    const code = crypto.randomUUID()
    const payload: IGoogleOAuthTokens = {
        accessToken,
        refreshToken,
        sessionToken: session.session?.token || fallbackSessionToken || "",
    }

    await redisService.set(getOAuthCodeKey(code), JSON.stringify(payload), OAUTH_CODE_TTL_SECONDS)

    return { code }
}

const exchangeGoogleOAuthCode = async (code: unknown): Promise<IGoogleOAuthTokens> => {
    if (typeof code !== "string" || !code.trim()) {
        throw new AppError(status.BAD_REQUEST, "OAuth code is required")
    }

    const rawPayload = await redisService.getAndDelete(getOAuthCodeKey(code.trim()))

    if (!rawPayload) {
        throw new AppError(status.UNAUTHORIZED, "Invalid or expired OAuth code")
    }

    return JSON.parse(rawPayload) as IGoogleOAuthTokens
}


export const AuthServices = {
    registerPatient,
    loginUser,
    getMe,
    getNewToken,
    changePassword,
    logoutUser,
    verifyEmail,
    resendVerificationOtp,
    resetPassword,
    forgetPassword,
    googleLoginSuccess,
    exchangeGoogleOAuthCode,
}