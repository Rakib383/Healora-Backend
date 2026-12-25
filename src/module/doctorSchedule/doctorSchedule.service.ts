import { DoctorSchedules, Prisma } from "../../generated/prisma/client";
import { UserStatus } from "../../generated/prisma/enums";
import { IQueryParams } from "../../interfaces/query.interface";
import { IRequestUser } from "../../interfaces/requestUser.interface";
import { prisma } from "../../lib/prisma";
import { QueryBuilder } from "../../utils/QueryBuilder";
import { doctorScheduleFilterableFields, doctorScheduleSearchableFields } from "./doctorSchedule.constant";
import { ICreateDoctorSchedulePayload, IUpdateDoctorSchedulePayload } from "./doctorSchedule.interface";
import { redisService } from "../../lib/redis";
import AppError from "../../errorHelpers/appError";
import status from "http-status";

const appointmentHoldTtlSeconds = 300;
const getAppointmentHoldKey = (doctorId: string, scheduleId: string) =>
    `appointment_hold:${doctorId}:${scheduleId}`;

export const getAppointmentHoldOwner = async (doctorId: string, scheduleId: string) =>
    redisService.getOwner(getAppointmentHoldKey(doctorId, scheduleId));

export const claimAppointmentHold = async (doctorId: string, scheduleId: string, userId: string) =>
    redisService.setIfAbsentOrMatches(
        getAppointmentHoldKey(doctorId, scheduleId),
        userId,
        appointmentHoldTtlSeconds,
    );

export const clearAppointmentHold = async (doctorId: string, scheduleId: string) =>
    redisService.deleteHold(getAppointmentHoldKey(doctorId, scheduleId));

export const releaseAppointmentHold = async (doctorId: string, scheduleId: string, userId: string) =>
    redisService.deleteIfMatches(getAppointmentHoldKey(doctorId, scheduleId), userId);

const createMyDoctorSchedule = async (user: IRequestUser, payload: ICreateDoctorSchedulePayload) => {
    const doctorData = await prisma.doctor.findUniqueOrThrow({
        where: {
            userId: user.userId
        }
    });

    const doctorScheduleData = payload.scheduleIds.map((scheduleId) => ({
        doctorId: doctorData.id,
        scheduleId
    }))

    await prisma.doctorSchedules.createMany({
        data: doctorScheduleData
    });

    const result = await prisma.doctorSchedules.findMany({
        where: {
            doctorId: doctorData.id,
            scheduleId: {
                in: payload.scheduleIds
            }
        },
        include: {
            schedule: true
        }
    })


    return result;
}

const getMyDoctorSchedules = async (user: IRequestUser, query: IQueryParams) => {
    const doctorData = await prisma.doctor.findUniqueOrThrow({
        where: {
            userId: user.userId
        }
    });
    const queryBuilder = new QueryBuilder<DoctorSchedules, Prisma.DoctorSchedulesWhereInput, Prisma.DoctorSchedulesInclude>(prisma.doctorSchedules,
        {
            doctorId: doctorData.id,
            ...query
        },
        {
            filterableFields: doctorScheduleFilterableFields,
            searchableFields: doctorScheduleSearchableFields
        })
    const doctorSchedules = await queryBuilder
        .search()
        .filter()
        .paginate()
        .include({
            schedule: true,
            doctor: {
                include: {
                    user: true,
                }
            }
        })
        .sort()
        .fields()
        .execute();
    return doctorSchedules;
}

const getAllDoctorSchedules = async (query: IQueryParams) => {
    const queryBuilder = new QueryBuilder<DoctorSchedules, Prisma.DoctorSchedulesWhereInput, Prisma.DoctorSchedulesInclude>(prisma.doctorSchedules, query, {
        filterableFields: doctorScheduleFilterableFields,
        searchableFields: doctorScheduleSearchableFields
    })

    const result = await queryBuilder
        .search()
        .filter()
        .paginate()
        .include({
            doctor: {
                include: {
                    user: true
                }
            },
            schedule: true
        })
        .sort()
        .execute();

    return result;
}

const getDoctorScheduleById = async (doctorId: string, scheduleId: string) => {
    const doctorSchedule = await prisma.doctorSchedules.findUnique({
        where: {
            doctorId_scheduleId: {
                doctorId: doctorId,
                scheduleId: scheduleId
            }
        },
        include: {
            schedule: true,
            doctor: { include: { user: true } }
        }
    });
    return doctorSchedule;
}

const getAvailableDoctorSchedules = async (doctorId: string) => {
    const slots = await prisma.doctorSchedules.findMany({
        where: {
            doctorId,
            isBooked: false,
            schedule: {
                startDateTime: {
                    gt: new Date()
                }
            },
            doctor: {
                user: {
                    deletedAt: null,
                    status: UserStatus.ACTIVE
                }
            }
        },
        include: {
            schedule: true
        },
        orderBy: {
            schedule: {
                startDateTime: "asc"
            }
        }
    });

    return Promise.all(slots.map(async (slot) => {
        const holder = await redisService.getOwner(getAppointmentHoldKey(doctorId, slot.scheduleId))
        return {
            ...slot,
            reserved: Boolean(holder),
            reservedBy: holder,
        }
    }))
};

const reserveAppointmentSlot = async (doctorId: string, scheduleId: string, user: IRequestUser) => {
    const slot = await prisma.doctorSchedules.findUnique({
        where: {
            doctorId_scheduleId: {
                doctorId,
                scheduleId,
            }
        },
        include: {
            schedule: {
                select: {
                    startDateTime: true,
                },
            },
            doctor: {
                select: {
                    user: {
                        select: {
                            deletedAt: true,
                            status: true,
                        },
                    },
                },
            },
        },
    })

    if (
        !slot
        || slot.isBooked
        || slot.schedule.startDateTime <= new Date()
        || slot.doctor.user.deletedAt !== null
        || slot.doctor.user.status !== UserStatus.ACTIVE
    ) {
        throw new AppError(status.CONFLICT, "This appointment time is no longer available")
    }

    const reserved = await claimAppointmentHold(doctorId, scheduleId, user.userId)

    if (!reserved) {
        throw new AppError(status.CONFLICT, "This appointment time is currently being selected")
    }

    return { reserved: true, expiresInSeconds: appointmentHoldTtlSeconds }
}

const releaseAppointmentSlot = async (doctorId: string, scheduleId: string, user: IRequestUser) => {
    await releaseAppointmentHold(doctorId, scheduleId, user.userId)
    return { reserved: false }
}


const updateMyDoctorSchedule = async (user: IRequestUser, payload: IUpdateDoctorSchedulePayload) => {
    const doctorData = await prisma.doctor.findUniqueOrThrow({
        where: {
            userId: user.userId
        }
    });

    const deleteIds = payload.scheduleIds.filter(schedule => schedule.shouldDelete).map(schedule => schedule.id);

    const createIds = payload.scheduleIds.filter(schedule => !schedule.shouldDelete).map(schedule => schedule.id);

    const result = await prisma.$transaction(async (tx) => {

        await tx.doctorSchedules.deleteMany({
            where: {
                isBooked: false,
                doctorId: doctorData.id,
                scheduleId: {
                    in: deleteIds
                }
            }
        });

        const doctorScheduleData = createIds.map((scheduleId) => ({
            doctorId: doctorData.id,
            scheduleId
        }))

        const result = await tx.doctorSchedules.createMany({
            data: doctorScheduleData
        });

        return result;
    })

    return result;
}

const deleteMyDoctorSchedule = async (id: string, user: IRequestUser) => {
    const doctorData = await prisma.doctor.findUniqueOrThrow({
        where: {
            userId: user.userId
        }
    });

    await prisma.doctorSchedules.deleteMany({
        where: {
            isBooked: false,
            doctorId: doctorData.id,
            scheduleId: id
        }
    });
}



export const DoctorScheduleService = {
    createMyDoctorSchedule,
    getAllDoctorSchedules,
    getDoctorScheduleById,
    getAvailableDoctorSchedules,
    updateMyDoctorSchedule,
    deleteMyDoctorSchedule,
    getMyDoctorSchedules,
    reserveAppointmentSlot,
    releaseAppointmentSlot,
}