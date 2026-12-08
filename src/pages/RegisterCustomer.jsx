import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useFormik, FormikProvider, FieldArray } from 'formik';
import * as Yup from 'yup';
import { toast } from 'react-toastify';
import { Icon } from '@iconify/react';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import Select from '../components/ui/Select';
import { isDemoGuardActive } from '../components/ui/ScreenCaptureGuard';
import {
    toggleVerificationMode,
    toggleFieldRejection
} from '../store/slices/customerRegistrationSlice';
import * as locationService from '../services/locationService';
import {
    getCustomerConfigs,
    getBrandCategories,
    registerCustomer,
    draftRegisterCustomer,
    updateDraftCustomer,
    getDraftCustomerById,
    getCustomerById,
    resubmitCustomerCorrection,
    approveCustomerFinance,
    sendCustomerForCorrection,
    salesHeadApproveCustomer,
    financeApproveCustomer,
    getPendingStageCustomers,
    resubmitCustomerCorrectionFinance,
    updateCustomerProfile
} from '../services/customerService';
import { uploadImage } from '../services/bucketService';
import { PATHS } from '../routes/paths';
import CorrectionRequestModal from '../components/ui/CorrectionRequestModal';

import { INITIAL_FORM_VALUES } from '../components/CustomerRegistration/constants';
import { mapCustomerToFormValues } from '../components/CustomerRegistration/helpers';
import { FirmCompanyDetails } from '../components/CustomerRegistration/FirmCompanyDetails';
import { AddressDetails } from '../components/CustomerRegistration/AddressDetails';
import { BusinessInformation } from '../components/CustomerRegistration/BusinessInformation';
import { ContactInformation } from '../components/CustomerRegistration/ContactInformation';
import { Overview } from '../components/CustomerRegistration/Overview';

export default function RegisterCustomer() {
    const dispatch = useDispatch();
    const navigate = useNavigate();

    const [searchParams, setSearchParams] = useSearchParams();
    const user = useSelector((state) => state.auth.user);
    const isSalesExecutive = user?.Department?.name?.toUpperCase() === 'SALES' && user?.EmployeeType?.toUpperCase() === 'EMPLOYEE';
    const isSalesHead = user?.Department?.name?.toUpperCase() === 'SALES' && user?.EmployeeType?.toUpperCase() === 'ADMIN';
    const isSalesUser = isSalesExecutive || isSalesHead;
    const isFinanceUser = ['FINANCE', 'F&A', 'F&A CFO', 'ACCOUNTING'].includes(user?.Department?.name?.toUpperCase()) || user?.EmployeeType?.toUpperCase() === 'SUPERADMIN';
    const hasApprovalAccess = user?.EmployeeType?.toUpperCase() === 'SUPERADMIN' || user?.pageAccess?.includes('APPROVALS') || isSalesHead || isFinanceUser;

    const steps = useMemo(() => {
        return ['Firm/Company Details', 'Address', 'Business Information', 'Contact Information', 'Overview'];
    }, []);

    const activeStep = useMemo(() => {
        const step = parseInt(searchParams.get('step'));
        return isNaN(step) ? 0 : Math.min(Math.max(0, step), steps.length - 1);
    }, [searchParams, steps]);

    const validationSchema = useMemo(() => Yup.object().shape({
        gstType: Yup.string().required('GST Type is required'),
        firmName: Yup.string().when('gstType', {
            is: (val) => val?.toLowerCase() !== 'un-registered' && val?.toLowerCase() !== 'unregistered',
            then: (schema) => schema.required('Firm Name is required'),
            otherwise: (schema) => schema.notRequired()
        }),
        shopName: Yup.string().when('gstType', {
            is: (val) => val?.toLowerCase() === 'un-registered' || val?.toLowerCase() === 'unregistered',
            then: (schema) => schema.required('Shop Name is required'),
            otherwise: (schema) => schema.notRequired()
        }),
        gstNumber: Yup.string().when('gstType', {
            is: (val) => val?.toLowerCase() !== 'un-registered' && val?.toLowerCase() !== 'unregistered',
            then: (schema) => schema.matches(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, 'Invalid GST format (e.g., 22ABCDE1234F1Z5)').required('GST Number is required'),
            otherwise: (schema) => schema.notRequired()
        }),
        aadharCard: Yup.string().when('gstType', {
            is: (val) => val?.toLowerCase() === 'un-registered' || val?.toLowerCase() === 'unregistered',
            then: (schema) => schema.test('aadhar-format', 'Aadhar No. must be 12 digits', val => !val || /^\d{12}$/.test(val)).nullable().optional(),
            otherwise: (schema) => schema.notRequired()
        }),
        panCard: Yup.string().when('gstType', {
            is: (val) => val?.toLowerCase() === 'un-registered' || val?.toLowerCase() === 'unregistered',
            then: (schema) => schema.test('pan-format', 'Invalid PAN format (e.g., ABCDE1234F)', val => !val || /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(val)).nullable().optional(),
            otherwise: (schema) => schema.notRequired()
        }),
        billToAddress: Yup.object().shape({
            branchName: Yup.string().required('Branch Name is required'),
            contactPerson: Yup.string().required('Contact Person is required'),
            contactNumber: Yup.string().matches(/^\d{10}$/, 'Contact No. must be exactly 10 digits').required('Contact Number is required'),
            address: Yup.string().required('Address is required'),
            city: Yup.string().required('City is required'),
            state: Yup.string().required('State is required'),
            zipCode: Yup.string().required('Pincode is required'),
            country: Yup.string().required('Country is required'),
            billingCurrency: Yup.string().required('Currency is required'),
            billingMode: Yup.string().required('Billing Mode is required'),
        }),
        customerShipToDetails: Yup.array().of(
            Yup.object().shape({
                branchName: Yup.string().required('Branch Name is required'),
                contactPerson: Yup.string().required('Contact Person is required'),
                contactNumber: Yup.string().matches(/^\d{10}$/, 'Contact No. must be exactly 10 digits').required('Contact Number is required'),
                address: Yup.string().required('Address is required'),
                city: Yup.string().required('City is required'),
                state: Yup.string().required('State is required'),
                zipCode: Yup.string().required('Pincode is required'),
                country: Yup.string().required('Country is required'),
                billingCurrency: Yup.string().required('Currency is required'),
                billingMode: Yup.string().required('Billing Mode is required'),
            })
        ).min(1, 'At least one shipping address is required'),
        ownerName: Yup.string().required('Proprietor/Partner Name is required'),
        mobileNo1: Yup.string()
            .required('Mobile No. 1 is required')
            .matches(/^[0-9]{10}$/, 'Mobile No. 1 must be exactly 10 digits'),
        mobileNo2: Yup.string()
            .test('mobile2-format', 'Mobile No. 2 must be exactly 10 digits', val => !val || /^[0-9]{10}$/.test(val))
            .nullable()
            .optional(),
        businessEmail: Yup.string().email('Invalid email').nullable().optional(),
        zoneRefId: Yup.string().required('Zone is required'),
        salesPersonRefId: Yup.string().required('Sales Person is required'),
        chequeDetails: Yup.array().of(
            Yup.object().shape({
                chequeNumber: Yup.string().test(
                    'cheque-image-required-with-number',
                    'Cheque photo is required when cheque number is provided',
                    function (val) {
                        const { chequeImage } = this.parent || {};
                        if (val && val.trim() && (!chequeImage || !chequeImage.trim())) {
                            return false;
                        }
                        return true;
                    }
                ),
                chequeImage: Yup.string().test(
                    'cheque-number-required-with-image',
                    'Cheque number is required when cheque photo is uploaded',
                    function (val) {
                        const { chequeNumber } = this.parent || {};
                        if (val && val.trim() && (!chequeNumber || !chequeNumber.trim())) {
                            return false;
                        }
                        return true;
                    }
                )
            })
        ),
        chequeRemark: Yup.string().optional().nullable(),
    }), []);

    const setStep = (step) => {
        const params = new URLSearchParams(searchParams);
        params.set('step', step.toString());
        setSearchParams(params);
    };

    const isVerificationMode = useSelector((state) => state.customerRegistration.isVerificationMode);
    const rejectedFields = useSelector((state) => state.customerRegistration.rejectedFields);



    const [configs, setConfigs] = useState({
        businessTypes: [],
        creditDays: [],
        courierNames: [],
        courierTimes: [],
        zones: [],
        cities: {},
        brands: [],
        specificLabs: [],
        salesPersons: [],
        gstTypes: [],
        plants: [],
        fittingCenters: []
    });

    const [uploading, setUploading] = useState({
        aadhar: false,
        pan: false,
        gst: false
    });

    const configsLoadedRef = useRef(false);
    const hasInitializedRef = useRef(false);

    const [savingDraft, setSavingDraft] = useState(false);
    const [saving, setSaving] = useState(false);
    const lastLoadedIdRef = useRef(null);
    const configsRef = useRef(configs);
    const formikRef = useRef(null);
    const [loadingDraftData, setLoadingDraftData] = useState(false);
    const [draftCustomerId, setDraftCustomerId] = useState('');
    const [correctionCustomerId, setCorrectionCustomerId] = useState('');
    const [approvalId, setApprovalId] = useState('');
    const [editCustomerId, setEditCustomerId] = useState('');
    const [isEditMode, setIsEditMode] = useState(false);
    const [correctionRequest, setCorrectionRequest] = useState(null);
    const [isApprovalMode, setIsApprovalMode] = useState(false);
    const [isReadOnlyMode, setIsReadOnlyMode] = useState(false);
    const [configsLoaded, setConfigsLoaded] = useState(false);
    const [currentStage, setCurrentStage] = useState('');
    const formik = useFormik({
        initialValues: INITIAL_FORM_VALUES,
        validationSchema,
        validateOnChange: false,
        validateOnBlur: true,
        onSubmit: async (values) => {
            const getLabel = (list, id, labelKey = 'name') => {
                if (!list || !Array.isArray(list)) return '';
                const item = list.find(item => String(item._id) === String(id));
                if (!item) return '';
                return item[labelKey] !== undefined ? item[labelKey] : item;
            };

            const resolvedDraftCustomerId = draftCustomerId || searchParams.get('draftId') || undefined;

            const resolvedCreditDays = (function() {
                const label = getLabel(configs.creditDays, values.creditDaysRefId, 'days');
                if (label !== undefined && label !== null && typeof label !== 'object') return String(label);
                if (typeof values.creditDays === 'object' && values.creditDays !== null) {
                    return String(values.creditDays.days ?? values.creditDays.name ?? values.creditDays.value ?? '');
                }
                return String(values.creditDays ?? '');
            })();

            const payload = {
                ...values,
                draftCustomerId: resolvedDraftCustomerId,
                draftId: resolvedDraftCustomerId,
                businessType: getLabel(configs.businessTypes || [], values.businessTypeRefId),
                salesPerson: getLabel(configs.salesPersons, values.salesPersonRefId, 'employeeName'),
                gstType: getLabel(configs.gstTypes, values.gstTypeRefId),
                gstTypeRefId: values.gstTypeRefId,
                gstNumber: values.gstNumber,
                gstCertificateImg: values.gstCertificateImg,
                businessEmail: values.businessEmail?.trim() || undefined,
                mobileNo1: values.mobileNo1?.trim() || undefined,
                mobileNo2: values.mobileNo2?.trim() || undefined,
                aadharCard: values.aadharCard?.trim() || undefined,
                aadharCardImg: values.aadharCardImg || undefined,
                panCard: values.panCard?.trim() || undefined,
                panCardImg: values.panCardImg || undefined,
                zone: getLabel(configs.zones, values.zoneRefId, 'zone'),
                specificLab: getLabel(configs.specificLabs, values.specificLabRefId),
                plant: getLabel(configs.plants, values.plantRefId),
                fittingCenter: getLabel(configs.fittingCenters, values.fittingCenterRefId),
                creditDays: resolvedCreditDays,
                creditDaysRefId: values.creditDaysRefId,
                courierName: getLabel(configs.courierNames, values.courierNameRefId),
                courierTime: getLabel(configs.courierTimes, values.courierTimeRefId, 'time'),
                creditLimit: Number(values.creditLimit) || 0,
                finalDiscount: Number(values.finalDiscount) || 0,
                IsGSTRegistered: values.gstType?.toLowerCase() !== 'un-registered' && values.gstType?.toLowerCase() !== 'unregistered',
                isGSTRegistered: values.gstType?.toLowerCase() !== 'un-registered' && values.gstType?.toLowerCase() !== 'unregistered',
                isGstRegistered: values.gstType?.toLowerCase() !== 'un-registered' && values.gstType?.toLowerCase() !== 'unregistered',
                proprietorName: values.proprietorName || values.ownerName,
                currentlyDealtBrands: values.currentlyDealtBrands || '',
                brands: (values.brands || []).map(b => ({
                    brandId: b.brandId || b._id,
                    brandName: b.brandName || b.name
                })),
                billToAddress: values.billToAddress ? {
                    ...values.billToAddress,
                    customerContactName: values.billToAddress.contactPerson,
                    customerContactNumber: values.billToAddress.contactNumber
                } : null,
                customerShipToDetails: (values.customerShipToDetails || []).map(addr => ({
                    ...addr,
                    customerContactName: addr.contactPerson,
                    customerContactNumber: addr.contactNumber
                }))
            };

            const getObj = (list, refId, labelKey = 'name') => {
                if (!refId) return undefined;
                return {
                    name: getLabel(list, refId, labelKey),
                    refId: refId
                };
            };

            let finalPayload = payload;
            if (approvalId) {
                finalPayload = {
                    ...payload,
                    password: values.customerpassword,
                    businessType: getObj(configs.businessTypes || [], values.businessTypeRefId),
                    salesPerson: getObj(configs.salesPersons, values.salesPersonRefId, 'employeeName'),
                    gstType: getObj(configs.gstTypes, values.gstTypeRefId),
                    zone: getObj(configs.zones, values.zoneRefId, 'zone'),
                    specificLab: getObj(configs.specificLabs, values.specificLabRefId),
                    plant: getObj(configs.plants, values.plantRefId),
                    fittingCenter: getObj(configs.fittingCenters, values.fittingCenterRefId),
                    creditDays: getObj(configs.creditDays, values.creditDaysRefId, 'days'),
                    courierName: getObj(configs.courierNames, values.courierNameRefId),
                    courierTime: getObj(configs.courierTimes, values.courierTimeRefId, 'time'),
                };
                delete finalPayload.customerpassword;
                delete finalPayload.businessTypeRefId;
                delete finalPayload.salesPersonRefId;
                delete finalPayload.gstTypeRefId;
                delete finalPayload.zoneRefId;
                delete finalPayload.specificLabRefId;
                delete finalPayload.plantRefId;
                delete finalPayload.fittingCenterRefId;
                delete finalPayload.creditDaysRefId;
                delete finalPayload.courierNameRefId;
                delete finalPayload.courierTimeRefId;
            }

            try {
                if (correctionCustomerId) {
                    // Filter payload to only include fields listed in correctionRequest.fieldsToCorrect
                    const correctionFields = correctionRequest?.fieldsToCorrect || [];
                    const filteredPayload = {};

                    correctionFields.forEach(field => {
                        const topKey = field.split(/[.[\]]+/)[0];
                        if (['address', 'brandCategories', 'brands'].includes(topKey)) {
                            // Send the entire array for complex nested structures
                            filteredPayload[topKey] = values[topKey];
                        } else if (values[field] !== undefined) {
                            filteredPayload[field] = values[field];
                        } else if (payload[field] !== undefined) {
                            filteredPayload[field] = payload[field];
                        }
                    });

                    // Relationship mapping: if RefId is rejected, ensure Label is sent, and vice-versa
                    const mappings = [
                        { id: 'businessTypeRefId', label: 'Business Category' },
                        { id: 'salesPersonRefId', label: 'salesPerson' },
                        { id: 'gstTypeRefId', label: 'gstType' },
                        { id: 'zoneRefId', label: 'zone' },
                        { id: 'specificLabRefId', label: 'specificLab' },
                        { id: 'plantRefId', label: 'plant' },
                        { id: 'fittingCenterRefId', label: 'fittingCenter' },
                        { id: 'creditDaysRefId', label: 'creditDays' },
                        { id: 'courierNameRefId', label: 'courierName' },
                        { id: 'courierTimeRefId', label: 'courierTime' }
                    ];

                    mappings.forEach(({ id, label }) => {
                        if (correctionFields.includes(id) || correctionFields.includes(label)) {
                            filteredPayload[id] = values[id];
                            filteredPayload[label] = payload[label];
                        }
                    });

                    // Calculated fields
                    if (correctionFields.includes('gstType') || correctionFields.includes('gstTypeRefId') || correctionFields.includes('IsGSTRegistered')) {
                        filteredPayload.IsGSTRegistered = payload.IsGSTRegistered;
                    }

                    // Calculated fields
                    if (correctionFields.includes('gstType') || correctionFields.includes('gstTypeRefId') || correctionFields.includes('IsGSTRegistered')) {
                        filteredPayload.IsGSTRegistered = payload.IsGSTRegistered;
                    }


                    if (isFinanceUser) {
                        await toast.promise(
                            resubmitCustomerCorrectionFinance(correctionCustomerId, filteredPayload), // finance-resubmit endpoint
                            {
                                pending: 'Finance Resubmitting corrections...',
                                success: 'Finance corrections resubmitted successfully! 👌',
                            }
                        );
                    } else {
                        // Sales Person or Sales Head
                        await toast.promise(
                            resubmitCustomerCorrection(correctionCustomerId, filteredPayload), // resubmit-correction endpoint
                            {
                                pending: 'Resubmitting corrections...',
                                success: 'Corrections resubmitted successfully! 👌',
                            }
                        );
                    }
                } else if (isApprovalMode) {
                    const approvalPayload = {
                        action: 'APPROVE',
                        remark: 'Done from ' + (currentStage === 'salesHead' ? 'Sales Head' : 'Finance') + ' team',
                        ...finalPayload
                    };
                    if (currentStage === 'salesHead') {
                        await toast.promise(
                            salesHeadApproveCustomer(approvalId, approvalPayload),
                            {
                                pending: 'Sales Head Approving...',
                                success: 'Customer approved by Sales Head! 👌',
                            }
                        );
                    } else if (currentStage === 'finance') {
                        await toast.promise(
                            financeApproveCustomer(approvalId, approvalPayload),
                            {
                                pending: 'Finance Approving...',
                                success: 'Customer approved by Finance! 👌',
                            }
                        );
                    } else {
                        // Fallback to existing logic if stage mismatch
                        await toast.promise(
                            approveCustomerFinance(approvalId, finalPayload),
                            {
                                pending: 'Approving...',
                                success: 'Customer approved! 👌',
                            }
                        );
                    }
                } else if (editCustomerId || isEditMode) {
                    finalPayload = {
                        ...payload,
                        businessType: getObj(configs.businessTypes || [], values.businessTypeRefId),
                        salesPerson: getObj(configs.salesPersons, values.salesPersonRefId, 'employeeName'),
                        gstType: getObj(configs.gstTypes, values.gstTypeRefId),
                        zone: getObj(configs.zones, values.zoneRefId, 'zone'),
                        specificLab: getObj(configs.specificLabs, values.specificLabRefId),
                        plant: getObj(configs.plants, values.plantRefId),
                        fittingCenter: getObj(configs.fittingCenters, values.fittingCenterRefId),
                        creditDays: getObj(configs.creditDays, values.creditDaysRefId, 'days'),
                        courierName: getObj(configs.courierNames, values.courierNameRefId),
                        courierTime: getObj(configs.courierTimes, values.courierTimeRefId, 'time'),
                        businessTypeRefId: values.businessTypeRefId,
                        salesPersonRefId: values.salesPersonRefId,
                        gstTypeRefId: values.gstTypeRefId,
                        zoneRefId: values.zoneRefId,
                        specificLabRefId: values.specificLabRefId,
                        plantRefId: values.plantRefId,
                        fittingCenterRefId: values.fittingCenterRefId,
                        creditDaysRefId: values.creditDaysRefId,
                        courierNameRefId: values.courierNameRefId,
                        courierTimeRefId: values.courierTimeRefId,
                    };

                    const targetId = editCustomerId || searchParams.get('customerId') || searchParams.get('editId');
                    await toast.promise(
                        updateCustomerProfile(targetId, finalPayload),
                        {
                            pending: 'Updating customer profile...',
                            success: 'Customer profile updated successfully! 👌',
                        }
                    );
                    navigate(PATHS.CUSTOMER.LIST);
                    return;
                } else {
                    await toast.promise(
                        registerCustomer(finalPayload),
                        {
                            pending: 'Registering customer...',
                            success: {
                                render({ data }) {
                                    return data?.data?.message || data?.message || "Customer registered and Pending sales head approval.";
                                }
                            },
                        }
                    );
                }
                navigate(PATHS.APPROVALS);
            } catch (error) {
                console.error('Registration error:', error);
                toast.error(error.error?.message || error.message || "Operation failed. Please try again. 🤯");
            }
        }
    });

    // Sync refs synchronously during render to avoid lag in memoized callbacks
    formikRef.current = formik;
    configsRef.current = configs;
    const loadDraftDataById = useCallback(async (id, manualConfigs = null) => {
        setLoadingDraftData(true);
        try {
            const response = await getDraftCustomerById(id);
            const customer = response.data?.customer || response.data || response;
            const currentConfigs = manualConfigs || configsRef.current;
            const formValues = mapCustomerToFormValues(customer, currentConfigs);

            formikRef.current.setValues(formValues, false);
            setDraftCustomerId(id);
            lastLoadedIdRef.current = id;
            setIsApprovalMode(false);
            setIsReadOnlyMode(false);
            setCorrectionRequest(null);
            setCurrentStage(customer.stage || '');
            toast.info('Draft data loaded');
        } catch (error) {
            console.error('Error loading draft data:', error);
            toast.error('Failed to load draft data');
        } finally {
            setLoadingDraftData(false);
        }
    }, []);

    const fetchCorrectionData = useCallback(async (id, manualConfigs = null) => {
        setLoadingDraftData(true);
        setIsApprovalMode(false);
        setIsReadOnlyMode(false);
        try {
            const response = await getCustomerById(id);
            const customer = response.data?.customer || response.data || response;
            const currentConfigs = manualConfigs || configsRef.current;
            const formValues = mapCustomerToFormValues(customer, currentConfigs);

            formikRef.current.setValues(formValues, false);
            setCorrectionCustomerId(id);
            lastLoadedIdRef.current = id;
            setCorrectionRequest(customer.correctionRequest || null);

            // Derive stage if missing
            let stage = customer.stage;
            if (!stage && customer.approvalWorkflow) {
                if (customer.approvalWorkflow.salesHeadApprovalStatus === 'REJECTED') stage = 'salesCorrection';
                else if (customer.approvalWorkflow.financeApprovalStatus === 'REJECTED') stage = 'financeCorrection';
                else if (customer.approvalWorkflow.salesHeadApprovalStatus === 'PENDING') stage = 'salesHead';
                else if (customer.approvalWorkflow.financeApprovalStatus === 'PENDING') stage = 'finance';
            }
            setCurrentStage(stage || '');
            toast.info('Correction details loaded. Please update the highlighted fields.');
        } catch (error) {
            console.error('Error loading correction data:', error);
            toast.error('Failed to load correction data');
        } finally {
            setLoadingDraftData(false);
        }
    }, []);

    const fetchApprovalData = useCallback(async (id, manualConfigs = null) => {
        setLoadingDraftData(true);
        setIsApprovalMode(false);
        setIsReadOnlyMode(false);
        try {
            const response = await getCustomerById(id);
            const customer = response.data?.customer || response.data || response;
            const currentConfigs = manualConfigs || configsRef.current;
            const formValues = mapCustomerToFormValues(customer, currentConfigs);

            formikRef.current.setValues(formValues, false);
            setApprovalId(id);
            lastLoadedIdRef.current = id;

            // Derive stage and check permissions
            const urlStage = searchParams.get('stage');
            const workflow = customer.approvalWorkflow || {};
            let stage = urlStage || customer.stage;
            let canApprove = false;

            if (stage === 'salesHead' || (!stage && workflow.salesHeadApprovalStatus === 'PENDING')) {
                stage = 'salesHead';
                canApprove = hasApprovalAccess && workflow.salesHeadApprovalStatus !== 'APPROVED';
            } else if (stage === 'finance' || (!stage && workflow.financeApprovalStatus === 'PENDING')) {
                stage = 'finance';
                canApprove = hasApprovalAccess && workflow.financeApprovalStatus !== 'APPROVED';
            } else if (hasApprovalAccess && workflow.salesHeadApprovalStatus === 'PENDING') {
                canApprove = true;
                stage = 'salesHead';
            } else if (hasApprovalAccess && workflow.financeApprovalStatus === 'PENDING') {
                canApprove = true;
                stage = 'finance';
            }

            setCurrentStage(stage || '');

            if (canApprove) {
                setIsApprovalMode(true);
                setIsReadOnlyMode(false);
            } else {
                setIsApprovalMode(false);
                setIsReadOnlyMode(true);
            }
            toast.info(canApprove ? `Loaded for ${stage === 'salesHead' ? 'Sales Head' : 'Finance'} approval.` : 'Application details loaded (View Only).');
        } catch (error) {
            console.error('Error loading approval data:', error);
            toast.error('Failed to load approval data');
        } finally {
            setLoadingDraftData(false);
        }
    }, [hasApprovalAccess, searchParams]);

    const fetchEditCustomerData = useCallback(async (id, manualConfigs = null) => {
        setLoadingDraftData(true);
        setIsApprovalMode(false);
        setIsReadOnlyMode(false);
        setIsEditMode(true);
        try {
            const response = await getCustomerById(id);
            const customer = response.data?.customer || response.data || response;
            const currentConfigs = manualConfigs || configsRef.current;
            const formValues = mapCustomerToFormValues(customer, currentConfigs);

            formikRef.current.setValues(formValues, false);
            setEditCustomerId(id);
            lastLoadedIdRef.current = id;
            toast.info('Customer details loaded for editing.');
        } catch (error) {
            console.error('Error loading customer for edit:', error);
            toast.error('Failed to load customer details');
        } finally {
            setLoadingDraftData(false);
        }
    }, []);

    useEffect(() => {
        const fetchConfigs = async () => {
            try {
                const [data, zoneRes] = await Promise.all([
                    getCustomerConfigs(),
                    locationService.getAllZones()
                ]);

                let zones = zoneRes?.data || zoneRes || [];
                if (!Array.isArray(zones) && zones && typeof zones === 'object') {
                    zones = zones.locations || zones.data || Object.values(zones).find(Array.isArray) || [];
                }

                Object.keys(data).forEach(key => {
                    if (data[key] && !Array.isArray(data[key]) && typeof data[key] === 'object') {
                        data[key] = data[key][key] || Object.values(data[key]).find(Array.isArray) || [];
                    }
                });

                let nextConfigs = null;
                setConfigs(prev => {
                    const next = { ...prev, ...data };
                    next.zones = Array.isArray(zones) ? zones : [];
                    Object.keys(next).forEach(key => {
                        if (key !== 'cities' && !Array.isArray(next[key])) {
                            next[key] = [];
                        }
                    });
                    nextConfigs = next;
                    return next;
                });
                setConfigsLoaded(true);
                configsRef.current = nextConfigs;
                configsLoadedRef.current = true;
            } catch (err) {
                console.error('Config load error:', err);
                toast.error('Failed to load form configurations');
            }
        };
        fetchConfigs();
    }, []); // Empty dependencies to run only ONCE on mount and prevent loops

    // Data Loading Effect - Responds to URL param changes
    useEffect(() => {
        if (!configsLoaded) return;

        const aId = searchParams.get('approvalId');
        const cId = searchParams.get('correctionId');
        const dId = searchParams.get('draftId');
        const eId = searchParams.get('editId') || (searchParams.get('mode') === 'edit' ? searchParams.get('customerId') : null);
        // Prioritize workflow IDs over draft IDs to avoid context switching after saves
        const currentId = aId || cId || dId || eId;

        // If we have an ID from URL, only fetch if it's different from what we last loaded
        if (currentId) {
            if (lastLoadedIdRef.current === currentId) return;

            lastLoadedIdRef.current = currentId;

            if (dId) loadDraftDataById(dId);
            else if (cId) fetchCorrectionData(cId);
            else if (aId) fetchApprovalData(aId);
            else if (eId) fetchEditCustomerData(eId);
        } else {
            // New Registration - Reset all modes ONLY if we were previously in a mode
            if (lastLoadedIdRef.current || draftCustomerId || correctionCustomerId || approvalId || editCustomerId) {
                lastLoadedIdRef.current = null;
                setDraftCustomerId('');
                setCorrectionCustomerId('');
                setApprovalId('');
                setEditCustomerId('');
                setIsApprovalMode(false);
                setIsReadOnlyMode(false);
                setIsEditMode(false);
                setCorrectionRequest(null);
                setCurrentStage('');
                formik.resetForm();
            }
        }
    }, [searchParams, configsLoaded, loadDraftDataById, fetchCorrectionData, fetchApprovalData, fetchEditCustomerData]);



    const handleMainAction = async () => {
        // Utility to flatten errors and get field names
        const getFlatErrors = (obj, prefix = '') => {
            let errors = [];
            if (!obj) return errors;

            for (const key in obj) {
                const value = obj[key];
                if (!value) continue;

                const path = prefix ? `${prefix}.${key}` : key;

                if (Array.isArray(value)) {
                    value.forEach((item, idx) => {
                        if (item && typeof item === 'object') {
                            errors = [...errors, ...getFlatErrors(item, `${path}[${idx}]`)];
                        } else if (item) {
                            errors.push({ path: `${path}[${idx}]`, message: item });
                        }
                    });
                } else if (typeof value === 'object') {
                    errors = [...errors, ...getFlatErrors(value, path)];
                } else {
                    errors.push({ path, message: value });
                }
            }
            return errors;
        };

        const formatLabel = (path, message) => {
            const cleanPath = path.replace(/\[\d+\]/g, '');
            const fieldName = cleanPath
                .split('.')
                .pop()
                .replace(/([A-Z])/g, ' $1')
                .replace(/^./, str => str.toUpperCase())
                .trim();

            const shipMatch = path.match(/customerShipToDetails\[(\d+)\]/);
            const prefix = shipMatch ? `Ship To ${parseInt(shipMatch[1], 10) + 1} - ` : '';
            const billMatch = path.includes('billToAddress');
            const billPrefix = billMatch ? 'Bill To - ' : '';

            return `${prefix}${billPrefix}${fieldName}${message ? `: ${message}` : ''}`;
        };

        const getFieldsForStep = (stepIdx) => {
            switch (stepIdx) {
                case 0:
                    return ['gstType', 'gstTypeRefId', 'firmName', 'gstNumber', 'gstCertificateImg', 'shopName', 'aadharCard', 'aadharCardImg', 'panCard', 'panCardImg', 'customerpassword'];
                case 1:
                    return ['billToAddress', 'customerShipToDetails'];
                case 2:
                    return ['minSalesValue', 'creditDaysRefId', 'proposedDiscount', 'finalDiscount', 'creditLimit', 'specificLabRefId', 'plantRefId', 'fittingCenterRefId', 'courierNameRefId', 'courierTimeRefId', 'chequeRemark', 'chequeDetails'];
                case 3:
                    return ['ownerName', 'mobileNo1', 'mobileNo2', 'businessEmail', 'zoneRefId', 'salesPersonRefId'];
                default:
                    return [];
            }
        };

        if (activeStep < steps.length - 1) {
            if (isDemoGuardActive() || isStepValid(activeStep)) {
                setStep(activeStep + 1);
                return;
            }

            const validationErrors = await formik.validateForm();
            const flatErrors = getFlatErrors(validationErrors);
            const stepFields = getFieldsForStep(activeStep);
            const stepErrors = flatErrors.filter(e => {
                const rootKey = e.path.split(/[.\[\]]+/)[0];
                return stepFields.includes(rootKey);
            });

            // Re-evaluate validity with the freshly calculated validation errors
            if (stepErrors.length === 0 && isStepValid(activeStep, validationErrors)) {
                setStep(activeStep + 1);
                return;
            }

            const labels = [...new Set(stepErrors.map(e => formatLabel(e.path, e.message)))];

            if (labels.length > 0) {
                toast.warning(`Please fix: ${labels.join(', ')}`);
            } else {
                toast.warning(`Please complete all required fields in ${steps[activeStep]}`);
            }

            // Mark all invalid fields as touched deeply
            const touched = { ...formik.touched };
            flatErrors.forEach(e => {
                const parts = e.path.split(/[.\[\]]+/).filter(Boolean);
                let current = touched;
                parts.forEach((part, i) => {
                    if (i === parts.length - 1) {
                        current[part] = true;
                    } else {
                        const nextPart = parts[i + 1];
                        const isNextIndex = /^\d+$/.test(nextPart);
                        if (!current[part]) {
                            current[part] = isNextIndex ? [] : {};
                        }
                        current = current[part];
                    }
                });
            });
            formik.setTouched(touched);
        } else {
            if (isReadOnlyMode) {
                navigate(PATHS.APPROVALS);
                return;
            }

            if (isApprovalMode) {
                const getObj = (list, refId, labelKey = 'name') => {
                    if (!refId) return undefined;
                    const item = (list || []).find(i => i._id === refId);
                    return {
                        name: item ? (item[labelKey] || item) : refId,
                        refId: refId
                    };
                };

                const finnalPayload = {
                    finalDiscount: Number(formik.values.finalDiscount) || 0,
                    creditLimit: Number(formik.values.creditLimit) || 0,
                    creditDays: getObj(configsRef.current.creditDays, formik.values.creditDaysRefId, 'days'),
                    proposedDiscount: Number(formik.values.proposedDiscount) || 0,
                    yearOfEstablishment: formik.values.yearOfEstablishment || ''
                };

                let serviceCall;
                const approvalPayload = {
                    action: 'APPROVE',
                    remark: 'Done from ' + (currentStage === 'salesHead' ? 'Sales Head' : 'Finance') + ' team',
                    finnalPayload: finnalPayload
                };

                if (currentStage === 'salesHead') {
                    serviceCall = salesHeadApproveCustomer(approvalId, approvalPayload);
                } else {
                    serviceCall = financeApproveCustomer(approvalId, approvalPayload);
                }

                await toast.promise(
                    serviceCall,
                    {
                        pending: 'Approving details...',
                        success: 'Successfully approved registration!',
                        error: 'Failed to approve registration'
                    }
                );
                navigate(PATHS.APPROVALS);
                return;
            }

            const errors = await formik.validateForm();
            const flatErrors = getFlatErrors(errors);
            if (flatErrors.length > 0) {
                const labels = [...new Set(flatErrors.map(e => formatLabel(e.path, e.message)))];
                toast.warning(`Missing/Invalid fields: ${labels.join(', ')}`);

                const touched = {};
                flatErrors.forEach(e => {
                    const parts = e.path.split(/[.[\]]+/).filter(Boolean);
                    let current = touched;
                    parts.forEach((part, i) => {
                        if (i === parts.length - 1) {
                            current[part] = true;
                        } else {
                            current[part] = current[part] || {};
                            current = current[part];
                        }
                    });
                });
                formik.setTouched(touched);
            } else {
                formik.handleSubmit();
            }
        }
    };


    const handleSaveDraft = useCallback(async () => {
        setSavingDraft(true);
        try {
            const values = formik.values;
            const getLabel = (list, id, labelKey = 'name') => {
                if (!list || !id || !Array.isArray(list)) return '';
                const item = list.find(item => String(item._id) === String(id));
                if (!item) return '';
                return item[labelKey] !== undefined ? item[labelKey] : item;
            };

            const resolvedDraftCustomerId = draftCustomerId || searchParams.get('draftId') || undefined;

            const resolvedCreditDays = (function() {
                const label = getLabel(configs.creditDays, values.creditDaysRefId, 'days');
                if (label !== undefined && label !== null && typeof label !== 'object') return String(label);
                if (typeof values.creditDays === 'object' && values.creditDays !== null) {
                    return String(values.creditDays.days ?? values.creditDays.name ?? values.creditDays.value ?? '');
                }
                return String(values.creditDays ?? '');
            })();

            const draftPayload = {
                ...values,
                draftCustomerId: resolvedDraftCustomerId,
                draftId: resolvedDraftCustomerId,
                businessType: getLabel(configs.businessTypes || [], values.businessTypeRefId),
                salesPerson: getLabel(configs.salesPersons, values.salesPersonRefId, 'employeeName'),
                gstType: getLabel(configs.gstTypes, values.gstTypeRefId),
                gstTypeRefId: values.gstTypeRefId,
                zone: getLabel(configs.zones, values.zoneRefId, 'zone'),
                specificLab: getLabel(configs.specificLabs, values.specificLabRefId),
                plant: getLabel(configs.plants, values.plantRefId),
                fittingCenter: getLabel(configs.fittingCenters, values.fittingCenterRefId),
                creditDays: resolvedCreditDays,
                creditDaysRefId: values.creditDaysRefId,
                courierName: getLabel(configs.courierNames, values.courierNameRefId),
                courierTime: getLabel(configs.courierTimes, values.courierTimeRefId, 'time'),
                mobileNo1: values.mobileNo1?.trim() || undefined,
                mobileNo2: values.mobileNo2?.trim() || undefined,
                creditLimit: Number(values.creditLimit) || 0,
                finalDiscount: Number(values.finalDiscount) || 0,
                IsGSTRegistered: values.gstType?.toLowerCase() !== 'un-registered' && values.gstType?.toLowerCase() !== 'unregistered',
                isGSTRegistered: values.gstType?.toLowerCase() !== 'un-registered' && values.gstType?.toLowerCase() !== 'unregistered',
                proprietorName: values.proprietorName || values.ownerName,
                currentlyDealtBrands: values.currentlyDealtBrands || '',
                billToAddress: values.billToAddress ? {
                    ...values.billToAddress,
                    customerContactName: values.billToAddress.contactPerson,
                    customerContactNumber: values.billToAddress.contactNumber
                } : null,
                customerShipToDetails: (values.customerShipToDetails || []).map(addr => ({
                    ...addr,
                    customerContactName: addr.contactPerson,
                    customerContactNumber: addr.contactNumber
                }))
            };

            const response = await toast.promise(
                draftCustomerId
                    ? updateDraftCustomer(draftCustomerId, draftPayload)
                    : draftRegisterCustomer(draftPayload),
                {
                    pending: draftCustomerId ? 'Updating draft...' : 'Saving draft...',
                    success: draftCustomerId ? 'Draft updated successfully! 👌' : 'Draft saved successfully! 👌',
                    error: draftCustomerId ? 'Failed to update draft' : 'Failed to save draft'
                }
            );

            if (response.success) {
                const newId = response.data?._id || response.data?.customer?._id || response.data?.draft?._id;
                if (newId) {
                    lastLoadedIdRef.current = newId;
                    setDraftCustomerId(newId);
                    const params = new URLSearchParams(searchParams);
                    params.set('draftId', newId);
                    setSearchParams(params);
                }
            }
        } catch (error) {
            console.error('Draft error:', error);
            toast.error(error.error?.message || error.message || "Failed to save draft.");
        } finally {
            setSavingDraft(false);
        }
    }, [formik.values, configs, draftCustomerId]);

    const handleSendForCorrection = async (correctionData) => {
        if (!approvalId) return;
        setSaving(true);
        try {
            // Match the payload structure from screenshots: action, remark, fieldsToCorrect
            const { targetRole, ...rest } = correctionData;

            const payload = {
                action: 'REQUEST_MODIFICATION',
                ...rest
            };

            let serviceCall;
            if (currentStage === 'salesHead') {
                // When sales head sends back, use sales-head-approve endpoint
                serviceCall = salesHeadApproveCustomer(approvalId, payload);
            } else if (currentStage === 'finance') {
                // When finance sends back, use finance-approve endpoint
                serviceCall = financeApproveCustomer(approvalId, payload);
            } else {
                serviceCall = sendCustomerForCorrection(approvalId, payload);
            }

            await toast.promise(
                serviceCall,
                {
                    pending: 'Sending for correction...',
                    success: 'Customer sent back for correction! 📝',
                }
            );
            navigate(PATHS.APPROVALS);
        } catch (error) {
            console.error('Correction error:', error);
            toast.error(error.message || "Failed to send for correction");
        } finally {
            setSaving(false);
        }
    };

    const [isCorrectionModalOpen, setIsCorrectionModalOpen] = useState(false);

    const handleFileUpload = async (e, fieldName, type) => {
        const file = e.target.files[0];
        if (!file) return;

        setUploading(prev => ({ ...prev, [type]: true }));
        try {
            const response = await uploadImage(file);
            const url = response.data?.url || response.url || response;
            formik.setFieldValue(fieldName, url);
            toast.success("Document uploaded successfully!");
        } catch (error) {
            toast.error('Upload failed');
        } finally {
            setUploading(prev => ({ ...prev, [type]: false }));
        }
    };

    const wrapInput = (Component, props, hideVerify = false) => {
        const { onChange: customOnChange, disabled: customDisabled, ...rest } = props;
        const isCorrectionField = correctionRequest?.fieldsToCorrect?.includes(props.name);

        const allowedApprovalFields = [
            'finalDiscount',
            'creditLimit',
            'creditDaysRefId',
            'proposedDiscount',
            'yearOfEstablishment'
        ];

        // Disable field if it's read only, or custom disabled. 
        // BUT if we are in approval mode, ONLY the allowed fields are enabled (overriding customDisabled).
        let isFieldDisabled;
        if (isApprovalMode) {
            isFieldDisabled = !allowedApprovalFields.includes(props.name);
        } else {
            isFieldDisabled = isReadOnlyMode || customDisabled;
        }

        const getIn = (obj, path) => {
            if (!obj || !path) return undefined;
            const keys = path.split(/[.[\]]+/).filter(Boolean);
            let current = obj;
            for (const key of keys) {
                if (!current || typeof current !== 'object') return undefined;
                current = current[key];
            }
            return current;
        };

        const fieldError = getIn(formik.errors, props.name);
        const fieldTouched = getIn(formik.touched, props.name);
        const fieldValue = getIn(formik.values, props.name);

        return (
            <div className={`relative ${isCorrectionField ? 'p-1 rounded-2xl bg-red-50/50 border border-red-100 ring-2 ring-red-500/20' : ''}`}>
                <Component
                    {...rest}
                    labelPlacement="top"
                    disabled={isFieldDisabled}
                    isVerificationMode={hideVerify ? false : isVerificationMode}
                    isRejected={rejectedFields[props.name]}
                    onToggleRejection={(fieldName) => dispatch(toggleFieldRejection({ fieldName }))}
                    error={fieldTouched && fieldError ? (typeof fieldError === 'string' ? { message: fieldError } : fieldError) : null}
                    onChange={(e) => {
                        if (['mobileNo1', 'mobileNo2'].includes(props.name)) {
                            const digits = (e.target.value || '').replace(/\D/g, '').slice(0, 10);
                            formik.setFieldValue(props.name, digits);
                            if (customOnChange) customOnChange(e);
                        } else if (customOnChange) {
                            customOnChange(e);
                        } else {
                            formik.handleChange(e);
                        }
                    }}
                    onBlur={formik.handleBlur}
                    value={rest.value !== undefined ? rest.value : (fieldValue ?? '')}
                />
                {isCorrectionField && (
                    <div className="absolute -top-2 -right-2 bg-red-500 text-white p-1 rounded-full shadow-lg animate-bounce z-20">
                        <Icon icon="mdi:alert-circle" className="text-sm" />
                    </div>
                )}
            </div>
        );
    };

    const isStepValid = (stepIdx = activeStep, currentErrors = formik.errors) => {
        const { values } = formik;
        const errors = currentErrors || {};

        switch (stepIdx) {
            case 0: // Firm/Company Details
                const st0Req = ['gstType'];
                const hasSt0Req = st0Req.every(f => !!values[f]);
                if (!hasSt0Req) return false;
                if (values.gstType?.toLowerCase() !== 'un-registered' && values.gstType?.toLowerCase() !== 'unregistered') {
                    return !!values.firmName && !!values.gstNumber && !!values.gstCertificateImg && !errors.firmName && !errors.gstNumber;
                }
                return !!values.shopName && !errors.shopName && !errors.aadharCard && !errors.panCard;

            case 1: // Address Details
                const billFields = ['branchName', 'contactPerson', 'contactNumber', 'address', 'city', 'state', 'zipCode'];
                const hasBillErrors = errors.billToAddress && typeof errors.billToAddress === 'object' && Object.keys(errors.billToAddress).length > 0;
                const billValid = billFields.every(f => !!values.billToAddress?.[f]) && !hasBillErrors;

                if (typeof errors.customerShipToDetails === 'string') return false;

                const shipValid = values.customerShipToDetails?.length > 0 && values.customerShipToDetails.every((addr, idx) => {
                    const hasFields = billFields.every(f => !!addr[f]);
                    const errObj = Array.isArray(errors.customerShipToDetails) ? errors.customerShipToDetails[idx] : null;
                    const hasErrors = errObj && typeof errObj === 'object' && Object.keys(errObj).length > 0;
                    return hasFields && !hasErrors;
                });
                return billValid && shipValid;

            case 2: { // Business Information
                const bizFields = ['creditDaysRefId'];
                const bizValid = bizFields.every(f => !!values[f]) && !errors.minSalesValue && !errors.creditDaysRefId;
                if (!bizValid) return false;

                if (values.hasBlankCheques) {
                    const cheques = values.chequeDetails || [];
                    // Verify no cheque is partially filled (e.g. number without photo or vice-versa)
                    for (let i = 0; i < Math.min(cheques.length, 3); i++) {
                        const hasNum = Boolean(cheques[i]?.chequeNumber?.trim());
                        const hasImg = Boolean(cheques[i]?.chequeImage?.trim());
                        if ((hasNum && !hasImg) || (!hasNum && hasImg)) {
                            return false;
                        }
                    }
                }
                return true;
            }

            case 3: // Contact Information
                const contactFields = ['ownerName', 'mobileNo1', 'zoneRefId', 'salesPersonRefId'];
                const hasRequiredContactFields = contactFields.every(f => !!values[f]);
                const isMobile1Valid = /^[0-9]{10}$/.test(values.mobileNo1 || '');
                const isMobile2Valid = !values.mobileNo2 || /^[0-9]{10}$/.test(values.mobileNo2);
                return hasRequiredContactFields &&
                    isMobile1Valid &&
                    isMobile2Valid &&
                    !errors.ownerName &&
                    !errors.mobileNo1 &&
                    !errors.mobileNo2 &&
                    !errors.zoneRefId &&
                    !errors.salesPersonRefId &&
                    !errors.businessEmail;

            case 4: // Overview
                return true;

            default: return false;
        }
    };

    const renderStepContent = (stepIdx) => {
        switch (stepIdx) {
            case 0: return (
                <FirmCompanyDetails
                    wrapInput={wrapInput}
                    configs={configs}
                    formik={formik}
                    handleFileUpload={handleFileUpload}
                    uploading={uploading}
                    isReadOnlyMode={isReadOnlyMode}
                />
            );
            case 1: return <AddressDetails formik={formik} wrapInput={wrapInput} configs={configs} isReadOnlyMode={isReadOnlyMode} />;
            case 2: return (
                <BusinessInformation
                    formik={formik}
                    wrapInput={wrapInput}
                    configs={configs}
                    isReadOnlyMode={isReadOnlyMode}
                    isApprovalMode={isApprovalMode}
                    handleFileUpload={handleFileUpload}
                    uploading={uploading}
                />
            );
            case 3: return <ContactInformation formik={formik} wrapInput={wrapInput} configs={configs} isReadOnlyMode={isReadOnlyMode} />;
            case 4: return <Overview formik={formik} configs={configs} isSalesUser={isSalesUser} />;
            default: return null;
        }
    };

    const customerName = formik.values.shopName || 'this customer';

    return (
        <div className="min-h-screen bg-gray-50 pb-12">
            {/* ── Top Header Banner ── */}
            <div className="bg-white border-b border-gray-200 px-3 sm:px-6 py-3 sm:py-4 mb-4 sm:mb-6 flex items-center justify-between gap-2 sm:gap-4">
                <div className="flex items-center gap-2 sm:gap-4 min-w-0 flex-1">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="flex items-center gap-1 text-gray-500 hover:text-gray-800 text-xs sm:text-sm font-semibold transition-colors flex-shrink-0"
                    >
                        <Icon icon="mdi:arrow-left" className="text-base sm:text-lg" /> <span className="hidden xs:inline">Go back</span>
                    </button>
                    <div className="h-5 w-px bg-gray-200 flex-shrink-0" />
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                        <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#2980B9] flex items-center justify-center flex-shrink-0">
                            <Icon icon="mdi:account-group-outline" className="text-white text-base sm:text-lg" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <h1 className="text-xs sm:text-sm font-black text-gray-800 uppercase tracking-widest truncate">
                                {isEditMode ? `Edit Customer: ${formik.values.shopName || formik.values.firmName || 'Details'}` : (isApprovalMode ? 'Review Customer Registration' : (correctionCustomerId ? 'Correct Customer Details' : 'Register Customer'))}
                            </h1>
                            <p className="text-[10px] sm:text-[11px] text-gray-400 font-medium truncate hidden sm:block">{isEditMode ? 'Update customer information, documents, and configuration' : 'Complete all required steps to submit or update customer account'}</p>
                        </div>
                    </div>
                </div>
                {!isReadOnlyMode && !isApprovalMode && !isEditMode && (
                    <div className="flex items-center gap-2 flex-shrink-0">
                        <button
                            type="button"
                            onClick={handleSaveDraft}
                            disabled={savingDraft || loadingDraftData}
                            className="flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-4 sm:py-2 rounded-lg border border-[#2980B9] text-[#2980B9] text-[11px] sm:text-[12px] font-bold hover:bg-blue-50 transition-all disabled:opacity-50"
                        >
                            <Icon icon={savingDraft ? "mdi:loading" : "mdi:content-save-outline"} className={savingDraft ? "animate-spin text-xs sm:text-sm" : "text-xs sm:text-sm"} />
                            <span className="hidden xs:inline">{savingDraft ? 'Saving...' : draftCustomerId ? 'Update Draft' : 'Save Draft'}</span>
                            <span className="xs:hidden">{savingDraft ? '...' : 'Draft'}</span>
                        </button>
                    </div>
                )}
            </div>

            <div className="max-w-5xl mx-auto px-4 space-y-4">
            {/* Correction Header */}
            {correctionRequest && (
                <div className="bg-red-50/80 border border-red-200 rounded-xl p-4 flex items-start gap-4 shadow-sm">
                    <div className="w-9 h-9 rounded-lg bg-red-500 text-white flex items-center justify-center shrink-0">
                        <Icon icon="mdi:comment-alert" className="text-xl" />
                    </div>
                    <div>
                        <h4 className="text-red-800 font-black uppercase tracking-widest text-xs mb-1">Correction Required</h4>
                        <p className="text-red-700 font-medium text-xs leading-relaxed">{correctionRequest.remark}</p>
                        <p className="text-red-500 text-[10px] uppercase font-bold tracking-widest mt-1">
                            Requested By: {correctionRequest.requestedBy?.employeeName || 'Finance'} • {correctionRequest.requestedAt ? new Date(correctionRequest.requestedAt).toLocaleDateString() : 'Recent'}
                        </p>
                    </div>
                </div>
            )}

                        {/* Edit Mode Banner */}
            {isEditMode && (
                <div className="bg-blue-50/80 border border-[#2980B9]/30 rounded-xl p-4 flex items-start gap-4 shadow-sm mb-4">
                    <div className="w-9 h-9 rounded-lg bg-[#2980B9] text-white flex items-center justify-center shrink-0">
                        <Icon icon="mdi:account-edit" className="text-xl" />
                    </div>
                    <div className="flex-1">
                        <h4 className="text-[#2980B9] font-black uppercase tracking-widest text-xs mb-1">
                            Customer Edit Mode
                        </h4>
                        <p className="text-gray-700 font-medium text-xs leading-relaxed">
                            You are editing an existing customer profile. All 5 registration steps, documents, blank cheques, and operational configurations are available for updating.
                        </p>
                    </div>
                </div>
            )}

            {/* Approval Mode Banner */}
            {isApprovalMode && (
                <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-4 flex items-start gap-4 shadow-sm">
                    <div className="w-9 h-9 rounded-lg bg-[#2980B9] text-white flex items-center justify-center shrink-0">
                        <Icon icon="mdi:shield-check" className="text-xl" />
                    </div>
                    <div className="flex-1">
                        <h4 className="text-[#2980B9] font-black uppercase tracking-widest text-xs mb-1">
                            {currentStage === 'salesHead' ? 'Sales Head Approval Mode' : 'Finance Approval Mode'}
                        </h4>
                        <p className="text-gray-700 font-medium text-xs leading-relaxed">
                            {currentStage === 'salesHead'
                                ? 'You are reviewing a customer registration as Sales Head. Please verify all details and Approve or Request Redirection.'
                                : 'You are reviewing a customer registration submitted by Sales. Please verify all details, provide mandatory details, and click Approve to finalize.'}
                        </p>
                    </div>
                    {hasApprovalAccess && (activeStep === 0 || activeStep === 1 || activeStep === steps.length - 1) && (
                        <button
                            type="button"
                            className="px-3 py-1.5 rounded-lg border border-[#2980B9] text-[#2980B9] text-xs font-bold hover:bg-blue-100/50 transition-all"
                            onClick={() => dispatch(toggleVerificationMode())}
                        >
                            {isVerificationMode ? 'Cancel Selection' : 'Send for Correction'}
                        </button>
                    )}
                </div>
            )}

            {isReadOnlyMode && (
                <div className="bg-gray-100 border border-gray-200 rounded-xl p-4 flex items-start gap-4 shadow-sm">
                    <div className="w-9 h-9 rounded-lg bg-gray-500 text-white flex items-center justify-center shrink-0">
                        <Icon icon="mdi:eye" className="text-xl" />
                    </div>
                    <div className="flex-1">
                        <h4 className="text-gray-800 font-black uppercase tracking-widest text-xs mb-1">View Only Mode</h4>
                        <p className="text-gray-600 font-medium text-xs leading-relaxed">
                            This registration is currently <span className="text-[#2980B9] font-bold">Pending {currentStage === 'salesHead' ? 'Sales Head' : 'Finance'} Approval</span>. Modifications are restricted at this stage.
                        </p>
                    </div>
                    <div className="px-3 py-1 bg-gray-200 text-gray-700 rounded-md text-[10px] font-black uppercase tracking-widest">
                        READ ONLY
                    </div>
                </div>
            )}

            {/* Main Content Card with Accordion */}
            <div className="max-w-6xl mx-auto">
                <div className="space-y-6">
                    {!configsLoaded || loadingDraftData ? (
                        <div className="flex flex-col items-center justify-center p-20 bg-white rounded-3xl border border-gray-100 shadow-sm animate-in fade-in zoom-in duration-500">
                            <div className="relative">
                                <div className="w-16 h-16 rounded-full border-4 border-erp-accent/10 border-t-erp-accent animate-spin" />
                                <Icon icon="mdi:account-details" className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-2xl text-erp-accent" />
                            </div>
                            <p className="mt-6 text-gray-400 font-black uppercase tracking-[0.2em] text-[10px] animate-pulse">Initializing Application...</p>
                        </div>
                    ) : (
                        <FormikProvider value={formik}>
                            {steps.map((label, idx) => {
                                const isActive = activeStep === idx;
                                const isValid = isStepValid(idx);
                                const isCompleted = idx < activeStep && isValid;
                                const hasError = !isValid && (idx < activeStep || formik.submitCount > 0);

                                return (
                                    <div
                                        key={idx}
                                        className={`bg-white rounded-xl border overflow-hidden transition-all duration-300 ${hasError
                                            ? 'border-red-300 shadow-sm'
                                            : isActive
                                                ? 'border-[#2980B9] shadow-md ring-1 ring-[#2980B9]/20'
                                                : 'border-gray-200 shadow-sm hover:border-gray-300'
                                            }`}
                                    >
                                        {/* Accordion Header */}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (idx <= activeStep || isStepValid(activeStep) || isReadOnlyMode || isApprovalMode || isEditMode || isDemoGuardActive()) {
                                                    setStep(idx);
                                                } else {
                                                    toast.warning(`Please complete the current step first.`);
                                                }
                                            }}
                                            className={`w-full flex items-center justify-between px-5 py-3.5 cursor-pointer transition-colors ${isActive ? 'bg-gray-50/80 border-b border-gray-100' : 'bg-white hover:bg-gray-50/50'}`}
                                        >
                                            <div className="flex items-center gap-3">
                                                <div className={`w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold transition-all ${hasError
                                                    ? 'bg-red-500 text-white'
                                                    : isActive
                                                        ? 'bg-[#2980B9] text-white shadow-sm'
                                                        : isCompleted
                                                            ? 'bg-emerald-600 text-white'
                                                            : 'bg-gray-100 text-gray-500'
                                                    }`}>
                                                    {hasError ? <Icon icon="mdi:alert-circle" className="text-base" /> : (isCompleted ? <Icon icon="mdi:check" className="text-base" /> : idx + 1)}
                                                </div>
                                                <div className="text-left">
                                                    <h3 className={`font-black uppercase tracking-widest text-xs transition-colors ${hasError
                                                        ? 'text-red-600'
                                                        : isActive
                                                            ? 'text-[#2980B9]'
                                                            : 'text-gray-700'
                                                        }`}>
                                                        {label}
                                                    </h3>
                                                    <p className="text-[10px] text-gray-400 font-medium">
                                                        {hasError ? 'Attention Required' : (isActive ? 'Currently Editing' : isCompleted ? 'Completed' : 'Pending Details')}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform duration-300 ${isActive ? 'rotate-180 bg-blue-50 text-[#2980B9]' : 'bg-gray-100 text-gray-400'}`}>
                                                <Icon icon="mdi:chevron-down" className="text-lg" />
                                            </div>
                                        </button>

                                        {/* Accordion Content */}
                                        {isActive && (
                                            <div className="p-6 md:p-8 animate-in fade-in duration-300">
                                                {renderStepContent(idx)}

                                                {/* Step Footer Navigation */}
                                                {!isReadOnlyMode && (
                                                    <div className="mt-8 pt-5 border-t border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-4">
                                                        <div className="flex items-center gap-2">
                                                            {!isApprovalMode && !isEditMode && (
                                                                <button
                                                                    type="button"
                                                                    onClick={handleSaveDraft}
                                                                    disabled={savingDraft || loadingDraftData}
                                                                    className="flex items-center gap-1.5 px-4 py-2 bg-white border border-gray-200 text-gray-600 text-[11px] font-bold uppercase tracking-wider rounded-lg hover:bg-gray-50 transition-all disabled:opacity-50"
                                                                >
                                                                    <Icon icon={draftCustomerId ? "mdi:cloud-check" : "mdi:content-save"} className="text-sm text-gray-400" />
                                                                    {draftCustomerId ? 'Update Draft' : 'Save Draft'}
                                                                </button>
                                                            )}

                                                            {activeStep > 0 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setStep(activeStep - 1)}
                                                                    className="flex items-center gap-1 px-4 py-2 bg-gray-100 text-gray-600 text-[11px] font-bold uppercase tracking-wider rounded-lg hover:bg-gray-200 transition-all"
                                                                >
                                                                    <Icon icon="mdi:chevron-left" className="text-base" />
                                                                    Back
                                                                </button>
                                                            )}
                                                        </div>

                                                        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                                                            {hasApprovalAccess && isApprovalMode && (
                                                                <div className="flex gap-2 w-full sm:w-auto">
                                                                    {!isVerificationMode ? (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => dispatch(toggleVerificationMode())}
                                                                            className="flex-1 sm:flex-none px-4 py-2 bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-bold uppercase tracking-wider rounded-lg hover:bg-amber-100 transition-all"
                                                                        >
                                                                            Needs Correction
                                                                        </button>
                                                                    ) : (
                                                                        <>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => dispatch(toggleVerificationMode())}
                                                                                className="flex-1 sm:flex-none px-4 py-2 bg-gray-100 text-gray-600 text-[11px] font-bold uppercase tracking-wider rounded-lg hover:bg-gray-200 transition-all"
                                                                            >
                                                                                Cancel
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    const fields = Object.keys(rejectedFields).filter(k => rejectedFields[k]);
                                                                                    if (fields.length === 0) {
                                                                                        toast.warning("Please select fields to reject");
                                                                                        return;
                                                                                    }
                                                                                    setCorrectionRequest({ fields, remarks: '' });
                                                                                    setIsCorrectionModalOpen(true);
                                                                                }}
                                                                                className="flex-1 sm:flex-none px-4 py-2 bg-red-600 text-white text-[11px] font-bold uppercase tracking-wider rounded-lg hover:bg-red-700 transition-all"
                                                                            >
                                                                                Confirm Rejection
                                                                            </button>
                                                                        </>
                                                                    )}
                                                                </div>
                                                            )}

                                                            <button
                                                                type="button"
                                                                disabled={isVerificationMode}
                                                                onClick={handleMainAction}
                                                                className={`flex-1 sm:flex-none flex items-center justify-center px-6 py-2 bg-[#2980B9] hover:bg-[#2471a3] text-white text-[11px] font-bold uppercase tracking-wider rounded-lg transition-all gap-1.5 shadow-sm active:scale-95 ${isVerificationMode ? 'opacity-30 cursor-not-allowed grayscale' : ''}`}
                                                            >
                                                                <span>
                                                                    {activeStep === steps.length - 1
                                                                        ? (isEditMode ? 'Update Customer' : (isApprovalMode ? (currentStage === 'salesHead' ? 'Approve as Sales Head' : 'Approve & Finalize (Finance)') : (correctionCustomerId ? 'Resubmit' : (hasApprovalAccess ? 'Register' : 'Submit'))))
                                                                        : 'Next Step'}
                                                                </span>
                                                                <Icon icon={activeStep === steps.length - 1 ? "mdi:check-decagram" : "mdi:arrow-right-circle"} className="text-sm" />
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}

                                                {isReadOnlyMode && activeStep === steps.length - 1 && (
                                                    <div className="mt-8 pt-5 border-t border-gray-100 flex justify-end">
                                                        <button
                                                            type="button"
                                                            onClick={handleMainAction}
                                                            className="px-6 py-2 bg-gray-800 text-white text-[11px] font-bold uppercase tracking-wider rounded-lg hover:bg-gray-900 transition-all active:scale-95"
                                                        >
                                                            Close Review
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </FormikProvider>
                    )}
                </div>

                {/* Footer removed and moved to top header */}
                <div className="h-32" />
            </div>

            <CorrectionRequestModal
                isOpen={isCorrectionModalOpen}
                onClose={() => setIsCorrectionModalOpen(false)}
                onSubmit={handleSendForCorrection}
                customerName={formik.values.shopName || formik.values.ownerName}
                initialFields={correctionRequest?.fields || correctionRequest?.fieldsToCorrect || []}
                loading={saving}
                showTargetRole={currentStage === 'salesHead'}
            />
            </div>
        </div>
    );
}




