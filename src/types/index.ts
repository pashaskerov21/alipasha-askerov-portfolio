export type PersonalInformationDataType = {
    title: string,
    description: string,
    keywords: string,
    author_name: string,
    author_url: string,
    social: {
        github: string,
        linkedin: string,
        whatsapp: string,
        mail: string,
    },
    home: {
        title: string,
        animationTitle: string,
        text: string,
        location: string,
        stack: string[],
    },
    aboutText: string,
    cv: string,
    image: string,
    experience: {
        id: number,
        position: string,
        company: string,
        location: string,
        start: string,
        end: string,
        description: string,
        responsibilities: string[],
    }[],
    education: {
        id: number,
        univercity: string,
        faculty: string,
        field: string,
        degree: string,
        start: string,
        end: string,
        score: number
    }[],
    services: {
        id: number,
        title: string,
        text: string,
        icon: string,
    }[]
};
